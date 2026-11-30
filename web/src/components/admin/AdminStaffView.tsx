import React, { useState, useMemo } from 'react';
import {
  Fingerprint,
  Users,
  Clock,
  IndianRupee,
  Plus,
  CheckCircle2,
  AlertTriangle,
  Download,
  Printer,
  Edit3,
  Trash2,
  X,
  LogIn,
  LogOut,
  ShieldCheck,
  Wallet
} from 'lucide-react';
import {
  AdminStoreData,
  StaffMember,
  StaffShift,
  AttendancePunchRecord,
  StaffAdvanceRecord,
  AdminExpense,
  formatINR,
  exportRowsToCSV
} from '../../lib/shopStore';
import { AdminNotifyFn, AdminConfirmFn } from './AdminNotifications';

interface AdminStaffViewProps {
  store: AdminStoreData;
  searchQuery: string;
  onUpdateStore: (next: AdminStoreData) => void;
  onNotify?: AdminNotifyFn;
  onConfirm?: AdminConfirmFn;
}

function parseMinutes(hhmm?: string): number | null {
  if (!hhmm || !hhmm.includes(':')) return null;
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

function nowHHMM(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export const AdminStaffView: React.FC<AdminStaffViewProps> = ({
  store,
  searchQuery,
  onUpdateStore,
  onNotify,
  onConfirm
}) => {
  const [subTab, setSubTab] = useState<'attendance' | 'directory' | 'shifts' | 'payroll'>('attendance');
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [shopFilter, setShopFilter] = useState<string>('ALL');

  const staffList = store.staff || [];
  const shifts = store.shifts || [];
  const logs = store.attendanceLogs || [];
  const advances = store.staffAdvances || [];

  // Biometric Punch Simulator State
  const [simStaffId, setSimStaffId] = useState<string>(staffList[0]?.id || '');
  const [simMethod, setSimMethod] = useState<'Fingerprint' | 'RFID' | 'PIN'>('Fingerprint');
  const [simTime, setSimTime] = useState<string>(() => nowHHMM());

  // Add/Edit Staff Modal
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [editingStaffId, setEditingStaffId] = useState<string | null>(null);
  const [stfName, setStfName] = useState('');
  const [stfPhone, setStfPhone] = useState('');
  const [stfRole, setStfRole] = useState<StaffMember['role']>('Cashier');
  const [stfShopId, setStfShopId] = useState(store.shops[0]?.id || 'shop-1');
  const [stfShiftId, setStfShiftId] = useState(shifts[0]?.id || 'shf-1');
  const [stfPayType, setStfPayType] = useState<StaffMember['payType']>('Monthly');
  const [stfBasePay, setStfBasePay] = useState('15000');
  const [stfDeviceId, setStfDeviceId] = useState('');
  const [stfFingerEnrolled, setStfFingerEnrolled] = useState(true);
  const [stfRfid, setStfRfid] = useState('');

  // Shift Modal
  const [shiftModalOpen, setShiftModalOpen] = useState(false);
  const [editingShiftId, setEditingShiftId] = useState<string | null>(null);
  const [shfName, setShfName] = useState('');
  const [shfStart, setShfStart] = useState('09:00');
  const [shfEnd, setShfEnd] = useState('18:00');
  const [shfGrace, setShfGrace] = useState('15');
  const [shfOtMult, setShfOtMult] = useState('1.5');

  // Advance Modal
  const [advModalOpen, setAdvModalOpen] = useState(false);
  const [advStaffId, setAdvStaffId] = useState(staffList[0]?.id || '');
  const [advAmount, setAdvAmount] = useState('1000');
  const [advMethod, setAdvMethod] = useState<'CASH' | 'UPI'>('CASH');
  const [advNote, setAdvNote] = useState('Salary advance');
  const [advPostExpense, setAdvPostExpense] = useState(true);

  const q = searchQuery.trim().toLowerCase();

  const filteredStaff = useMemo(() => {
    return staffList.filter(s => {
      if (shopFilter !== 'ALL' && s.shopId !== shopFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.empCode.toLowerCase().includes(q) ||
        s.role.toLowerCase().includes(q) ||
        s.phone.includes(q)
      );
    });
  }, [staffList, shopFilter, q]);

  const dateLogs = useMemo(() => {
    return logs.filter(l => {
      if (l.date !== selectedDate) return false;
      if (shopFilter !== 'ALL' && l.shopId !== shopFilter) return false;
      if (!q) return true;
      return l.staffName.toLowerCase().includes(q) || l.empCode.toLowerCase().includes(q);
    });
  }, [logs, selectedDate, shopFilter, q]);

  // Payroll summary for selected month (YYYY-MM)
  const monthPrefix = selectedDate.slice(0, 7);
  const payrollRows = useMemo(() => {
    return filteredStaff.map(member => {
      const mLogs = logs.filter(l => l.staffId === member.id && l.date.startsWith(monthPrefix));
      const presentDays = mLogs.filter(l => l.status === 'Present' || l.status === 'Late').length;
      const halfDays = mLogs.filter(l => l.status === 'Half Day').length;
      const leaveDays = mLogs.filter(l => l.status === 'Leave').length;
      const lateMins = mLogs.reduce((s, l) => s + (l.lateMinutes || 0), 0);
      const otMins = mLogs.reduce((s, l) => s + (l.overtimeMinutes || 0), 0);
      const shift = shifts.find(sh => sh.id === member.shiftId);
      const otMult = shift?.overtimeMultiplier || 1.5;

      const dailyEquivalent =
        member.payType === 'Monthly'
          ? member.basePay / 30
          : member.payType === 'Daily'
          ? member.basePay
          : member.basePay * 8;

      const hourlyRate = dailyEquivalent / 8;
      const earnedBase =
        member.payType === 'Monthly'
          ? member.basePay
          : Number(((presentDays + halfDays * 0.5) * dailyEquivalent).toFixed(0));

      const otPay = Number(((otMins / 60) * hourlyRate * otMult).toFixed(0));
      const lateDeduction = Number(((lateMins / 60) * hourlyRate).toFixed(0));
      const staffAdv = advances
        .filter(a => a.staffId === member.id && a.date.startsWith(monthPrefix))
        .reduce((s, a) => s + a.amount, 0);

      const netPayable = Math.max(0, earnedBase + otPay - lateDeduction - staffAdv);
      return {
        member,
        presentDays,
        halfDays,
        leaveDays,
        lateMins,
        otMins,
        earnedBase,
        otPay,
        lateDeduction,
        staffAdv,
        netPayable
      };
    });
  }, [filteredStaff, logs, advances, shifts, monthPrefix]);

  // KPI Metrics for today
  const todayStr = new Date().toISOString().slice(0, 10);
  const todayLogs = logs.filter(l => l.date === todayStr);
  const onDutyCount = todayLogs.filter(l => l.status === 'Present' || l.status === 'Late').length;
  const lateCount = todayLogs.filter(l => l.status === 'Late').length;
  const leaveCount = todayLogs.filter(l => l.status === 'Leave' || l.status === 'Absent').length;
  const enrolledCount = staffList.filter(s => s.fingerEnrolled).length;
  const totalNetPayroll = payrollRows.reduce((s, r) => s + r.netPayable, 0);

  const handleBiometricPunch = (action: 'IN' | 'OUT') => {
    const member = staffList.find(s => s.id === simStaffId);
    if (!member) return;
    if (simMethod === 'Fingerprint' && !member.fingerEnrolled) {
      onNotify?.({
        type: 'warning',
        title: 'Fingerprint Not Enrolled',
        message: `${member.name} has no enrolled fingerprint. Use RFID/PIN fallback or enroll finger in Staff Directory.`
      });
      return;
    }

    const shift = shifts.find(sh => sh.id === member.shiftId) || shifts[0];
    const punchMin = parseMinutes(simTime) ?? parseMinutes(nowHHMM()) ?? 540;
    const shiftStartMin = parseMinutes(shift?.startTime) ?? 540;
    const shiftEndMin = parseMinutes(shift?.endTime) ?? 1080;
    const grace = shift?.graceMinutes ?? 15;

    const existingIdx = logs.findIndex(l => l.staffId === member.id && l.date === selectedDate);

    if (action === 'IN') {
      const lateMinutes = punchMin > shiftStartMin + grace ? punchMin - shiftStartMin : 0;
      const status: AttendancePunchRecord['status'] = lateMinutes > 0 ? 'Late' : 'Present';

      if (existingIdx >= 0 && logs[existingIdx].checkIn) {
        onNotify?.({
          type: 'info',
          title: 'Duplicate Scan Ignored',
          message: `${member.name} already checked in at ${logs[existingIdx].checkIn} on ${selectedDate}.`
        });
        return;
      }

      const newLog: AttendancePunchRecord = {
        id: `att-${Date.now()}`,
        staffId: member.id,
        empCode: member.empCode,
        staffName: member.name,
        shopId: member.shopId,
        date: selectedDate,
        checkIn: simTime,
        method: simMethod,
        status,
        lateMinutes,
        overtimeMinutes: 0,
        note: `${simMethod} punch recorded`
      };

      const nextLogs = existingIdx >= 0 ? logs.map((l, i) => (i === existingIdx ? { ...l, ...newLog, id: l.id } : l)) : [newLog, ...logs];
      onUpdateStore({ ...store, attendanceLogs: nextLogs });
      onNotify?.({
        type: status === 'Late' ? 'warning' : 'success',
        title: `${simMethod} Check-In Recorded`,
        message: `${member.name} (${member.empCode}) checked in at ${simTime}${lateMinutes > 0 ? ` (${lateMinutes}m late)` : ''}.`
      });
    } else {
      if (existingIdx < 0 || !logs[existingIdx].checkIn) {
        onNotify?.({
          type: 'warning',
          title: 'No Check-In Found',
          message: `${member.name} must check in first on ${selectedDate} before checking out.`
        });
        return;
      }
      const overtimeMinutes = punchMin > shiftEndMin ? punchMin - shiftEndMin : 0;
      const nextLogs = logs.map((l, i) =>
        i === existingIdx
          ? {
              ...l,
              checkOut: simTime,
              overtimeMinutes,
              note: `${l.note ? l.note + ' · ' : ''}Out via ${simMethod}`
            }
          : l
      );
      onUpdateStore({ ...store, attendanceLogs: nextLogs });
      onNotify?.({
        type: 'success',
        title: `${simMethod} Check-Out Recorded`,
        message: `${member.name} checked out at ${simTime}${overtimeMinutes > 0 ? ` (+${overtimeMinutes}m OT)` : ''}.`
      });
    }
  };

  const handleMarkStatus = (member: StaffMember, status: AttendancePunchRecord['status']) => {
    const existingIdx = logs.findIndex(l => l.staffId === member.id && l.date === selectedDate);
    const updated: AttendancePunchRecord = {
      id: existingIdx >= 0 ? logs[existingIdx].id : `att-${Date.now()}`,
      staffId: member.id,
      empCode: member.empCode,
      staffName: member.name,
      shopId: member.shopId,
      date: selectedDate,
      checkIn: status === 'Leave' || status === 'Absent' ? undefined : logs[existingIdx]?.checkIn || '09:00',
      checkOut: status === 'Leave' || status === 'Absent' ? undefined : logs[existingIdx]?.checkOut,
      method: 'Manual Regularized',
      status,
      lateMinutes: 0,
      overtimeMinutes: logs[existingIdx]?.overtimeMinutes || 0,
      note: `Admin marked ${status}`
    };
    const nextLogs = existingIdx >= 0 ? logs.map((l, i) => (i === existingIdx ? updated : l)) : [updated, ...logs];
    onUpdateStore({ ...store, attendanceLogs: nextLogs });
    onNotify?.({ type: 'info', title: 'Attendance Updated', message: `${member.name} marked as ${status} for ${selectedDate}.` });
  };

  const openAddStaff = () => {
    setEditingStaffId(null);
    setStfName('');
    setStfPhone('');
    setStfRole('Cashier');
    setStfShopId(store.shops[0]?.id || 'shop-1');
    setStfShiftId(shifts[0]?.id || 'shf-1');
    setStfPayType('Monthly');
    setStfBasePay('15000');
    setStfDeviceId(String(101 + staffList.length));
    setStfFingerEnrolled(true);
    setStfRfid(`RF-${1001 + staffList.length}`);
    setStaffModalOpen(true);
  };

  const openEditStaff = (m: StaffMember) => {
    setEditingStaffId(m.id);
    setStfName(m.name);
    setStfPhone(m.phone);
    setStfRole(m.role);
    setStfShopId(m.shopId);
    setStfShiftId(m.shiftId);
    setStfPayType(m.payType);
    setStfBasePay(String(m.basePay));
    setStfDeviceId(m.deviceUserId);
    setStfFingerEnrolled(m.fingerEnrolled);
    setStfRfid(m.rfidCardNo || '');
    setStaffModalOpen(true);
  };

  const handleSaveStaff = (e: React.FormEvent) => {
    e.preventDefault();
    if (!stfName.trim()) return;
    const payVal = Math.max(0, Number(stfBasePay) || 0);

    if (editingStaffId) {
      const next = staffList.map(s =>
        s.id === editingStaffId
          ? {
              ...s,
              name: stfName.trim(),
              phone: stfPhone.trim(),
              role: stfRole,
              shopId: stfShopId,
              shiftId: stfShiftId,
              payType: stfPayType,
              basePay: payVal,
              deviceUserId: stfDeviceId.trim() || s.deviceUserId,
              fingerEnrolled: stfFingerEnrolled,
              enrolledFingers: stfFingerEnrolled ? Math.max(1, s.enrolledFingers || 2) : 0,
              rfidCardNo: stfRfid.trim() || undefined
            }
          : s
      );
      onUpdateStore({ ...store, staff: next });
      onNotify?.({ type: 'success', title: 'Staff Updated', message: `${stfName.trim()} details saved.` });
    } else {
      const newMember: StaffMember = {
        id: `stf-${Date.now()}`,
        empCode: `EMP-${String(staffList.length + 1).padStart(2, '0')}`,
        deviceUserId: stfDeviceId.trim() || String(101 + staffList.length),
        name: stfName.trim(),
        phone: stfPhone.trim(),
        shopId: stfShopId,
        role: stfRole,
        shiftId: stfShiftId,
        payType: stfPayType,
        basePay: payVal,
        fingerEnrolled: stfFingerEnrolled,
        enrolledFingers: stfFingerEnrolled ? 2 : 0,
        rfidCardNo: stfRfid.trim() || undefined,
        status: 'Active',
        joinedDate: new Date().toISOString().slice(0, 10)
      };
      onUpdateStore({ ...store, staff: [...staffList, newMember] });
      setSimStaffId(newMember.id);
      onNotify?.({ type: 'success', title: 'Staff Enrolled', message: `${newMember.name} (${newMember.empCode}) added.` });
    }
    setStaffModalOpen(false);
  };

  const handleSaveShift = (e: React.FormEvent) => {
    e.preventDefault();
    if (!shfName.trim()) return;
    const grace = Math.max(0, Number(shfGrace) || 15);
    const otMult = Math.max(1, Number(shfOtMult) || 1.5);

    if (editingShiftId) {
      const next = shifts.map(s =>
        s.id === editingShiftId
          ? { ...s, name: shfName.trim(), startTime: shfStart, endTime: shfEnd, graceMinutes: grace, overtimeMultiplier: otMult }
          : s
      );
      onUpdateStore({ ...store, shifts: next });
      onNotify?.({ type: 'success', title: 'Shift Updated', message: `${shfName.trim()} updated.` });
    } else {
      const created: StaffShift = {
        id: `shf-${Date.now()}`,
        name: shfName.trim(),
        startTime: shfStart,
        endTime: shfEnd,
        graceMinutes: grace,
        halfDayMinutes: 240,
        overtimeMultiplier: otMult
      };
      onUpdateStore({ ...store, shifts: [...shifts, created] });
      onNotify?.({ type: 'success', title: 'Shift Added', message: `${created.name} created.` });
    }
    setShiftModalOpen(false);
  };

  const handleSaveAdvance = (e: React.FormEvent) => {
    e.preventDefault();
    const member = staffList.find(s => s.id === advStaffId);
    const amt = Number(advAmount) || 0;
    if (!member || amt <= 0) return;

    const newAdv: StaffAdvanceRecord = {
      id: `adv-${Date.now()}`,
      date: new Date().toISOString().slice(0, 10),
      staffId: member.id,
      staffName: member.name,
      amount: amt,
      method: advMethod,
      note: advNote.trim() || 'Salary advance'
    };

    let nextExpenses = store.expenses;
    if (advPostExpense) {
      const exp: AdminExpense = {
        id: `exp-adv-${Date.now()}`,
        date: newAdv.date,
        title: `Staff Advance: ${member.name} (${newAdv.note})`,
        category: 'Staff Salary / Advance',
        shopId: member.shopId,
        amount: amt
      };
      nextExpenses = [exp, ...store.expenses];
    }

    onUpdateStore({
      ...store,
      staffAdvances: [newAdv, ...advances],
      expenses: nextExpenses
    });
    setAdvModalOpen(false);
    onNotify?.({
      type: 'success',
      title: 'Staff Advance Recorded',
      message: `${formatINR(amt)} advance recorded for ${member.name}${advPostExpense ? ' & posted to expenses' : ''}.`
    });
  };

  const handlePrintPayslip = (row: (typeof payrollRows)[number]) => {
    const companyName = store.company?.name || 'Barakah Bepaar Retail & Wholesale';
    const w = window.open('', '_blank', 'width=520,height=640');
    if (!w) return;
    w.document.write(`
      <html><head><title>Payslip - ${row.member.name}</title>
      <style>
        body { font-family: 'Segoe UI', Arial, sans-serif; padding: 24px; color: #0F172A; }
        h2 { margin: 0 0 4px 0; color: #1F4E63; }
        table { width: 100%; border-collapse: collapse; margin-top: 14px; }
        th, td { border: 1px solid #CBD5E1; padding: 8px 10px; text-align: left; font-size: 13px; }
        th { background: #F1F5F9; }
        .right { text-align: right; }
        .net { font-size: 16px; font-weight: 800; background: #DCFCE7; color: #15803D; }
      </style></head><body>
      <h2>${companyName}</h2>
      <div style="font-size:12px;color:#475569;">Staff Salary Slip · Month: <strong>${monthPrefix}</strong></div>
      <hr style="border:none;border-top:1px solid #CBD5E1;margin:12px 0;" />
      <div style="font-size:13px;">
        <strong>Employee:</strong> ${row.member.name} (${row.member.empCode})<br/>
        <strong>Role:</strong> ${row.member.role} · <strong>Pay Type:</strong> ${row.member.payType}<br/>
        <strong>Attendance:</strong> ${row.presentDays} Present · ${row.halfDays} Half Day · ${row.leaveDays} Leave · ${row.otMins}m OT
      </div>
      <table>
        <thead><tr><th>Component</th><th class="right">Amount</th></tr></thead>
        <tbody>
          <tr><td>Base / Earned Salary</td><td class="right">${formatINR(row.earnedBase)}</td></tr>
          <tr><td>Overtime Pay (${row.otMins} mins)</td><td class="right">+ ${formatINR(row.otPay)}</td></tr>
          <tr><td>Late Mark Deduction (${row.lateMins} mins)</td><td class="right">- ${formatINR(row.lateDeduction)}</td></tr>
          <tr><td>Staff Advances Deducted</td><td class="right">- ${formatINR(row.staffAdv)}</td></tr>
          <tr class="net"><td>Net Payable</td><td class="right">${formatINR(row.netPayable)}</td></tr>
        </tbody>
      </table>
      <div style="margin-top:36px;display:flex;justify-content:space-between;font-size:12px;color:#475569;">
        <span>Employee Signature</span><span>Authorized Signatory</span>
      </div>
      <script>window.print();</script>
      </body></html>
    `);
    w.document.close();
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Top 4 KPI Tiles */}
      <div className="bb-grid-4">
        <div className="bb-kpi-tile" style={{ background: 'linear-gradient(135deg, #1F4E63 0%, #2D6A4F 100%)', color: '#FFFFFF' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 12, opacity: 0.85 }}>On Duty Today</span>
            <CheckCircle2 size={18} />
          </div>
          <div style={{ fontSize: 26, fontWeight: 800, marginTop: 6 }}>
            {onDutyCount} <span style={{ fontSize: 13, fontWeight: 500, opacity: 0.8 }}>/ {staffList.length} Staff</span>
          </div>
          <div style={{ fontSize: 11.5, opacity: 0.8, marginTop: 4 }}>Live biometric &amp; RFID check-ins</div>
        </div>

        <div className="bb-kpi-tile" style={{ background: 'var(--bb-surface-card)', border: '1px solid var(--bb-border)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--bb-text-muted)' }}>
            <span style={{ fontSize: 12 }}>Late / On Leave</span>
            <Clock size={18} color="#D97706" />
          </div>
          <div style={{ fontSize: 26, fontWeight: 800, marginTop: 6, color: 'var(--bb-text-primary)' }}>
            {lateCount} <span style={{ fontSize: 13, fontWeight: 600, color: '#D97706' }}>Late</span> · {leaveCount}{' '}
            <span style={{ fontSize: 13, fontWeight: 600, color: '#64748B' }}>Leave</span>
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--bb-text-muted)', marginTop: 4 }}>Auto-evaluated against shift grace</div>
        </div>

        <div className="bb-kpi-tile" style={{ background: 'var(--bb-surface-card)', border: '1px solid var(--bb-border)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--bb-text-muted)' }}>
            <span style={{ fontSize: 12 }}>Biometric Enrolled</span>
            <Fingerprint size={18} color="#0D9488" />
          </div>
          <div style={{ fontSize: 26, fontWeight: 800, marginTop: 6, color: 'var(--bb-text-primary)' }}>
            {enrolledCount} / {staffList.length}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--bb-text-muted)', marginTop: 4 }}>Fingerprint + RFID/PIN fallback</div>
        </div>

        <div className="bb-kpi-tile" style={{ background: 'var(--bb-surface-card)', border: '1px solid var(--bb-border)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', color: 'var(--bb-text-muted)' }}>
            <span style={{ fontSize: 12 }}>Est. Net Payroll ({monthPrefix})</span>
            <IndianRupee size={18} color="#2D6A4F" />
          </div>
          <div style={{ fontSize: 26, fontWeight: 800, marginTop: 6, color: 'var(--bb-text-primary)' }}>
            {formatINR(totalNetPayroll)}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--bb-text-muted)', marginTop: 4 }}>After OT &amp; staff advance deductions</div>
        </div>
      </div>

      {/* Sub-Tabs & Shop Filter */}
      <div className="bb-card" style={{ padding: '12px 16px', display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <button className={`bb-filter-chip ${subTab === 'attendance' ? 'active' : ''}`} onClick={() => setSubTab('attendance')}>
            <Fingerprint size={14} style={{ marginRight: 5 }} /> Live Attendance
          </button>
          <button className={`bb-filter-chip ${subTab === 'directory' ? 'active' : ''}`} onClick={() => setSubTab('directory')}>
            <Users size={14} style={{ marginRight: 5 }} /> Staff &amp; Biometrics ({staffList.length})
          </button>
          <button className={`bb-filter-chip ${subTab === 'shifts' ? 'active' : ''}`} onClick={() => setSubTab('shifts')}>
            <Clock size={14} style={{ marginRight: 5 }} /> Shifts &amp; Rules ({shifts.length})
          </button>
          <button className={`bb-filter-chip ${subTab === 'payroll' ? 'active' : ''}`} onClick={() => setSubTab('payroll')}>
            <Wallet size={14} style={{ marginRight: 5 }} /> Payroll &amp; Advances
          </button>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <select className="bb-input" style={{ width: 'auto', minWidth: 165 }} value={shopFilter} onChange={e => setShopFilter(e.target.value)}>
            <option value="ALL">All Shops Combined</option>
            {store.shops.map(sh => (
              <option key={sh.id} value={sh.id}>
                {sh.code} · {sh.name}
              </option>
            ))}
          </select>
          {subTab === 'attendance' && (
            <input type="date" className="bb-input" style={{ width: 'auto' }} value={selectedDate} onChange={e => setSelectedDate(e.target.value)} />
          )}
        </div>
      </div>

      {/* ====================================================================
          SUBTAB 1: LIVE ATTENDANCE & BIOMETRIC PUNCH SIMULATOR
          ==================================================================== */}
      {subTab === 'attendance' && (
        <>
          {/* Biometric Scanner Simulator Card for Client Demo */}
          <div className="bb-card" style={{ borderLeft: '4px solid #0D9488' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14.5, display: 'flex', alignItems: 'center', gap: 7, color: 'var(--bb-text-primary)' }}>
                  <Fingerprint size={18} color="#0D9488" /> Biometric Device / Counter Punch Simulator
                </div>
                <div style={{ fontSize: 12, color: 'var(--bb-text-muted)', marginTop: 2 }}>
                  Simulate a live Fingerprint, RFID Card, or PIN punch from eSSL / ZKTeco / Mantra scanner for demo.
                </div>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                <select className="bb-input" style={{ width: 'auto', minWidth: 170 }} value={simStaffId} onChange={e => setSimStaffId(e.target.value)}>
                  {staffList.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.empCode} · {s.name} ({s.fingerEnrolled ? 'FP Ready' : 'No FP'})
                    </option>
                  ))}
                </select>

                <select className="bb-input" style={{ width: 'auto' }} value={simMethod} onChange={e => setSimMethod(e.target.value as any)}>
                  <option value="Fingerprint">Fingerprint</option>
                  <option value="RFID">RFID Card</option>
                  <option value="PIN">Staff PIN</option>
                </select>

                <input type="time" className="bb-input" style={{ width: 'auto' }} value={simTime} onChange={e => setSimTime(e.target.value)} />

                <button className="bb-btn bb-btn-primary" onClick={() => handleBiometricPunch('IN')}>
                  <LogIn size={14} /> Punch In
                </button>
                <button className="bb-btn bb-btn-outline" onClick={() => handleBiometricPunch('OUT')}>
                  <LogOut size={14} /> Punch Out
                </button>
              </div>
            </div>
          </div>

          {/* Daily Attendance Register */}
          <div className="bb-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--bb-text-primary)' }}>
                  Attendance Register · {selectedDate}
                </div>
                <div style={{ fontSize: 12, color: 'var(--bb-text-muted)' }}>
                  Showing {dateLogs.length} punch record(s) · Regularize missed punches or mark leave inline
                </div>
              </div>
              <button
                className="bb-btn bb-btn-outline"
                onClick={() =>
                  exportRowsToCSV(
                    `attendance_${selectedDate}.csv`,
                    ['Emp Code', 'Staff Name', 'Date', 'Check In', 'Check Out', 'Method', 'Status', 'Late (m)', 'OT (m)', 'Note'],
                    dateLogs.map(l => [
                      l.empCode,
                      l.staffName,
                      l.date,
                      l.checkIn || '-',
                      l.checkOut || '-',
                      l.method,
                      l.status,
                      l.lateMinutes,
                      l.overtimeMinutes,
                      l.note || ''
                    ])
                  )
                }
              >
                <Download size={14} /> Export CSV
              </button>
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table className="bb-table">
                <thead>
                  <tr>
                    <th>Staff</th>
                    <th>Shift</th>
                    <th>Check-In</th>
                    <th>Check-Out</th>
                    <th>Method</th>
                    <th>Status</th>
                    <th>Late / OT</th>
                    <th style={{ textAlign: 'right' }}>Regularize</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredStaff.map(member => {
                    const log = dateLogs.find(l => l.staffId === member.id);
                    const shift = shifts.find(sh => sh.id === member.shiftId);
                    return (
                      <tr key={member.id}>
                        <td>
                          <div style={{ fontWeight: 700 }}>{member.name}</div>
                          <div style={{ fontSize: 11, color: 'var(--bb-text-muted)' }}>
                            {member.empCode} · {member.role}
                          </div>
                        </td>
                        <td style={{ fontSize: 12 }}>
                          {shift ? `${shift.name} (${shift.startTime}-${shift.endTime})` : '-'}
                        </td>
                        <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{log?.checkIn || '—'}</td>
                        <td style={{ fontFamily: 'monospace', fontWeight: 600 }}>{log?.checkOut || '—'}</td>
                        <td>
                          {log ? (
                            <span style={{ fontSize: 11.5, padding: '2px 8px', borderRadius: 99, background: 'rgba(13,148,136,0.12)', color: '#0F766E', fontWeight: 600 }}>
                              {log.method}
                            </span>
                          ) : (
                            <span style={{ fontSize: 11.5, color: 'var(--bb-text-muted)' }}>No Punch</span>
                          )}
                        </td>
                        <td>
                          {log?.status === 'Present' && <span className="bb-status-badge-green">Present</span>}
                          {log?.status === 'Late' && (
                            <span style={{ fontSize: 11.5, padding: '2px 8px', borderRadius: 99, background: '#FEF3C7', color: '#B45309', fontWeight: 700 }}>
                              Late
                            </span>
                          )}
                          {log?.status === 'Leave' && (
                            <span style={{ fontSize: 11.5, padding: '2px 8px', borderRadius: 99, background: '#E0E7FF', color: '#3730A3', fontWeight: 700 }}>
                              Leave
                            </span>
                          )}
                          {(!log || log.status === 'Absent') && (
                            <span style={{ fontSize: 11.5, padding: '2px 8px', borderRadius: 99, background: '#FEE2E2', color: '#B91C1C', fontWeight: 700 }}>
                              Absent
                            </span>
                          )}
                        </td>
                        <td style={{ fontSize: 12 }}>
                          {log?.lateMinutes ? <span style={{ color: '#B45309', fontWeight: 600 }}>{log.lateMinutes}m late</span> : null}
                          {log?.lateMinutes && log?.overtimeMinutes ? ' · ' : null}
                          {log?.overtimeMinutes ? <span style={{ color: '#15803D', fontWeight: 600 }}>+{log.overtimeMinutes}m OT</span> : null}
                          {!log?.lateMinutes && !log?.overtimeMinutes ? '—' : null}
                        </td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <button className="bb-btn bb-btn-outline" style={{ padding: '4px 8px', fontSize: 11.5, marginRight: 4 }} onClick={() => handleMarkStatus(member, 'Present')}>
                            Present
                          </button>
                          <button className="bb-btn bb-btn-outline" style={{ padding: '4px 8px', fontSize: 11.5 }} onClick={() => handleMarkStatus(member, 'Leave')}>
                            Leave
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* ====================================================================
          SUBTAB 2: STAFF & BIOMETRICS DIRECTORY
          ==================================================================== */}
      {subTab === 'directory' && (
        <div className="bb-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--bb-text-primary)' }}>Staff &amp; Biometric Enrollment Directory</div>
              <div style={{ fontSize: 12, color: 'var(--bb-text-muted)' }}>Map Device User IDs, Fingerprint templates, RFID cards &amp; Pay Rates</div>
            </div>
            <button className="bb-btn bb-btn-primary" onClick={openAddStaff}>
              <Plus size={14} /> Add Staff Member
            </button>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table className="bb-table">
              <thead>
                <tr>
                  <th>Emp / Device ID</th>
                  <th>Name &amp; Phone</th>
                  <th>Shop &amp; Role</th>
                  <th>Shift</th>
                  <th>Pay Structure</th>
                  <th>Biometric Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredStaff.map(m => {
                  const shop = store.shops.find(s => s.id === m.shopId);
                  const shift = shifts.find(s => s.id === m.shiftId);
                  return (
                    <tr key={m.id}>
                      <td>
                        <div style={{ fontWeight: 700 }}>{m.empCode}</div>
                        <div style={{ fontSize: 11, color: 'var(--bb-text-muted)' }}>Device ID: #{m.deviceUserId}</div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 700 }}>{m.name}</div>
                        <div style={{ fontSize: 11.5, color: 'var(--bb-text-muted)' }}>{m.phone}</div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{m.role}</div>
                        <div style={{ fontSize: 11, color: 'var(--bb-text-muted)' }}>{shop?.name || 'Main Store'}</div>
                      </td>
                      <td style={{ fontSize: 12 }}>{shift?.name || '-'}</td>
                      <td>
                        <div style={{ fontWeight: 700 }}>{formatINR(m.basePay)}</div>
                        <div style={{ fontSize: 11, color: 'var(--bb-text-muted)' }}>{m.payType}</div>
                      </td>
                      <td>
                        {m.fingerEnrolled ? (
                          <span className="bb-status-badge-green" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <ShieldCheck size={12} /> {m.enrolledFingers} Finger(s) {m.rfidCardNo ? `+ ${m.rfidCardNo}` : ''}
                          </span>
                        ) : (
                          <span style={{ fontSize: 11.5, padding: '2px 8px', borderRadius: 99, background: '#FEF3C7', color: '#B45309', fontWeight: 600 }}>
                            Pending Enrollment
                          </span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <button className="bb-btn bb-btn-outline" style={{ padding: '4px 8px', fontSize: 11.5, marginRight: 5 }} onClick={() => openEditStaff(m)}>
                          <Edit3 size={12} /> Edit
                        </button>
                        <button
                          className="bb-btn bb-btn-outline"
                          style={{ padding: '4px 8px', fontSize: 11.5, color: '#DC2626', borderColor: '#FCA5A5' }}
                          onClick={() =>
                            onConfirm?.({
                              title: 'Remove Staff Member',
                              message: `Remove ${m.name} (${m.empCode}) from active staff directory?`,
                              confirmLabel: 'Remove',
                              danger: true,
                              onConfirm: () => {
                                onUpdateStore({ ...store, staff: staffList.filter(s => s.id !== m.id) });
                                onNotify?.({ type: 'info', title: 'Staff Removed', message: `${m.name} removed.` });
                              }
                            })
                          }
                        >
                          <Trash2 size={12} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ====================================================================
          SUBTAB 3: SHIFTS & ROSTER RULES
          ==================================================================== */}
      {subTab === 'shifts' && (
        <div className="bb-card">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <div>
              <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--bb-text-primary)' }}>Shift Templates &amp; Grace Rules</div>
              <div style={{ fontSize: 12, color: 'var(--bb-text-muted)' }}>Used to automatically calculate Late Marks and Overtime Hours</div>
            </div>
            <button
              className="bb-btn bb-btn-primary"
              onClick={() => {
                setEditingShiftId(null);
                setShfName('');
                setShfStart('09:00');
                setShfEnd('18:00');
                setShfGrace('15');
                setShfOtMult('1.5');
                setShiftModalOpen(true);
              }}
            >
              <Plus size={14} /> New Shift
            </button>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table className="bb-table">
              <thead>
                <tr>
                  <th>Shift Name</th>
                  <th>Start Time</th>
                  <th>End Time</th>
                  <th>Grace Period</th>
                  <th>OT Multiplier</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {shifts.map(sh => (
                  <tr key={sh.id}>
                    <td style={{ fontWeight: 700 }}>{sh.name}</td>
                    <td style={{ fontFamily: 'monospace' }}>{sh.startTime}</td>
                    <td style={{ fontFamily: 'monospace' }}>{sh.endTime}</td>
                    <td>{sh.graceMinutes} mins</td>
                    <td>{sh.overtimeMultiplier}x Hourly</td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button
                        className="bb-btn bb-btn-outline"
                        style={{ padding: '4px 8px', fontSize: 11.5 }}
                        onClick={() => {
                          setEditingShiftId(sh.id);
                          setShfName(sh.name);
                          setShfStart(sh.startTime);
                          setShfEnd(sh.endTime);
                          setShfGrace(String(sh.graceMinutes));
                          setShfOtMult(String(sh.overtimeMultiplier));
                          setShiftModalOpen(true);
                        }}
                      >
                        <Edit3 size={12} /> Edit
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ====================================================================
          SUBTAB 4: PAYROLL & STAFF ADVANCES (KHATA)
          ==================================================================== */}
      {subTab === 'payroll' && (
        <>
          <div className="bb-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 8 }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 15, color: 'var(--bb-text-primary)' }}>
                  Auto Salary Sheet · {monthPrefix}
                </div>
                <div style={{ fontSize: 12, color: 'var(--bb-text-muted)' }}>
                  Base Pay + Overtime − Late Deductions − Staff Advances = Net Payable
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  className="bb-btn bb-btn-outline"
                  onClick={() => {
                    setAdvStaffId(staffList[0]?.id || '');
                    setAdvAmount('1000');
                    setAdvModalOpen(true);
                  }}
                >
                  <Plus size={14} /> Record Staff Advance
                </button>
                <button
                  className="bb-btn bb-btn-primary"
                  onClick={() =>
                    exportRowsToCSV(
                      `payroll_${monthPrefix}.csv`,
                      ['Emp Code', 'Name', 'Pay Type', 'Present Days', 'OT (m)', 'Base Pay', 'OT Pay', 'Late Ded.', 'Advances', 'Net Payable'],
                      payrollRows.map(r => [
                        r.member.empCode,
                        r.member.name,
                        r.member.payType,
                        r.presentDays,
                        r.otMins,
                        r.earnedBase,
                        r.otPay,
                        r.lateDeduction,
                        r.staffAdv,
                        r.netPayable
                      ])
                    )
                  }
                >
                  <Download size={14} /> Export Payroll CSV
                </button>
              </div>
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table className="bb-table">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Attendance</th>
                    <th>Base / Earned</th>
                    <th>OT Pay</th>
                    <th>Late Ded.</th>
                    <th>Advances</th>
                    <th>Net Payable</th>
                    <th style={{ textAlign: 'right' }}>Payslip</th>
                  </tr>
                </thead>
                <tbody>
                  {payrollRows.map(r => (
                    <tr key={r.member.id}>
                      <td>
                        <div style={{ fontWeight: 700 }}>{r.member.name}</div>
                        <div style={{ fontSize: 11, color: 'var(--bb-text-muted)' }}>{r.member.empCode} · {r.member.payType}</div>
                      </td>
                      <td style={{ fontSize: 12 }}>
                        {r.presentDays}P · {r.leaveDays}L · {r.otMins}m OT
                      </td>
                      <td>{formatINR(r.earnedBase)}</td>
                      <td style={{ color: '#15803D', fontWeight: 600 }}>+{formatINR(r.otPay)}</td>
                      <td style={{ color: '#B45309' }}>-{formatINR(r.lateDeduction)}</td>
                      <td style={{ color: '#DC2626' }}>-{formatINR(r.staffAdv)}</td>
                      <td style={{ fontWeight: 800, color: 'var(--bb-text-primary)' }}>{formatINR(r.netPayable)}</td>
                      <td style={{ textAlign: 'right' }}>
                        <button className="bb-btn bb-btn-outline" style={{ padding: '4px 9px', fontSize: 11.5 }} onClick={() => handlePrintPayslip(r)}>
                          <Printer size={12} /> Print Slip
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bb-card">
            <div style={{ fontWeight: 700, fontSize: 14.5, marginBottom: 10, color: 'var(--bb-text-primary)' }}>
              Staff Advances &amp; Loan Ledger
            </div>
            <div style={{ overflowX: 'auto' }}>
              <table className="bb-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Staff Name</th>
                    <th>Mode</th>
                    <th>Note</th>
                    <th style={{ textAlign: 'right' }}>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {advances.map(a => (
                    <tr key={a.id}>
                      <td>{a.date}</td>
                      <td style={{ fontWeight: 600 }}>{a.staffName}</td>
                      <td>{a.method}</td>
                      <td style={{ color: 'var(--bb-text-muted)' }}>{a.note}</td>
                      <td style={{ textAlign: 'right', fontWeight: 700 }}>{formatINR(a.amount)}</td>
                    </tr>
                  ))}
                  {advances.length === 0 && (
                    <tr>
                      <td colSpan={5} style={{ textAlign: 'center', color: 'var(--bb-text-muted)', padding: 16 }}>
                        No advances recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* ====================================================================
          MODALS: ADD/EDIT STAFF, SHIFT, ADVANCE
          ==================================================================== */}
      {staffModalOpen && (
        <div className="bb-modal-backdrop" onClick={() => setStaffModalOpen(false)}>
          <div className="bb-modal-card" style={{ maxWidth: 480 }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <strong style={{ fontSize: 15 }}>{editingStaffId ? 'Edit Staff & Biometrics' : 'Add Staff Member'}</strong>
              <button onClick={() => setStaffModalOpen(false)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--bb-text-muted)' }}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveStaff} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div className="bb-grid-2">
                <div>
                  <label className="bb-label">Staff Name *</label>
                  <input className="bb-input" required value={stfName} onChange={e => setStfName(e.target.value)} placeholder="e.g. R. Senthil" />
                </div>
                <div>
                  <label className="bb-label">Phone</label>
                  <input className="bb-input" value={stfPhone} onChange={e => setStfPhone(e.target.value)} placeholder="98400..." />
                </div>
              </div>
              <div className="bb-grid-2">
                <div>
                  <label className="bb-label">Role</label>
                  <select className="bb-input" value={stfRole} onChange={e => setStfRole(e.target.value as StaffMember['role'])}>
                    <option value="Cashier">Cashier</option>
                    <option value="Manager">Manager</option>
                    <option value="Packer">Packer</option>
                    <option value="Helper">Helper</option>
                    <option value="Delivery">Delivery</option>
                  </select>
                </div>
                <div>
                  <label className="bb-label">Assigned Shop</label>
                  <select className="bb-input" value={stfShopId} onChange={e => setStfShopId(e.target.value)}>
                    {store.shops.map(sh => (
                      <option key={sh.id} value={sh.id}>{sh.name}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="bb-grid-2">
                <div>
                  <label className="bb-label">Shift</label>
                  <select className="bb-input" value={stfShiftId} onChange={e => setStfShiftId(e.target.value)}>
                    {shifts.map(sh => (
                      <option key={sh.id} value={sh.id}>{sh.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="bb-label">Biometric Device ID</label>
                  <input className="bb-input" value={stfDeviceId} onChange={e => setStfDeviceId(e.target.value)} placeholder="106" />
                </div>
              </div>
              <div className="bb-grid-2">
                <div>
                  <label className="bb-label">Pay Basis</label>
                  <select className="bb-input" value={stfPayType} onChange={e => setStfPayType(e.target.value as StaffMember['payType'])}>
                    <option value="Monthly">Monthly Salary</option>
                    <option value="Daily">Daily Wage</option>
                    <option value="Hourly">Hourly Rate</option>
                  </select>
                </div>
                <div>
                  <label className="bb-label">Base Pay (₹)</label>
                  <input type="number" className="bb-input" value={stfBasePay} onChange={e => setStfBasePay(e.target.value)} />
                </div>
              </div>
              <div className="bb-grid-2">
                <div>
                  <label className="bb-label">RFID Card No (Fallback)</label>
                  <input className="bb-input" value={stfRfid} onChange={e => setStfRfid(e.target.value)} placeholder="RF-1006" />
                </div>
                <div style={{ display: 'flex', alignItems: 'center', paddingTop: 18 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
                    <input type="checkbox" checked={stfFingerEnrolled} onChange={e => setStfFingerEnrolled(e.target.checked)} />
                    Fingerprint Enrolled
                  </label>
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                <button type="button" className="bb-btn bb-btn-outline" onClick={() => setStaffModalOpen(false)}>Cancel</button>
                <button type="submit" className="bb-btn bb-btn-primary">Save Staff</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {shiftModalOpen && (
        <div className="bb-modal-backdrop" onClick={() => setShiftModalOpen(false)}>
          <div className="bb-modal-card" style={{ maxWidth: 420 }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <strong style={{ fontSize: 15 }}>{editingShiftId ? 'Edit Shift' : 'Create Shift'}</strong>
              <button onClick={() => setShiftModalOpen(false)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--bb-text-muted)' }}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveShift} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <label className="bb-label">Shift Name</label>
                <input className="bb-input" required value={shfName} onChange={e => setShfName(e.target.value)} placeholder="e.g. Morning Shift" />
              </div>
              <div className="bb-grid-2">
                <div>
                  <label className="bb-label">Start Time</label>
                  <input type="time" className="bb-input" value={shfStart} onChange={e => setShfStart(e.target.value)} />
                </div>
                <div>
                  <label className="bb-label">End Time</label>
                  <input type="time" className="bb-input" value={shfEnd} onChange={e => setShfEnd(e.target.value)} />
                </div>
              </div>
              <div className="bb-grid-2">
                <div>
                  <label className="bb-label">Grace Period (mins)</label>
                  <input type="number" className="bb-input" value={shfGrace} onChange={e => setShfGrace(e.target.value)} />
                </div>
                <div>
                  <label className="bb-label">OT Multiplier (x)</label>
                  <input type="number" step="0.1" className="bb-input" value={shfOtMult} onChange={e => setShfOtMult(e.target.value)} />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                <button type="button" className="bb-btn bb-btn-outline" onClick={() => setShiftModalOpen(false)}>Cancel</button>
                <button type="submit" className="bb-btn bb-btn-primary">Save Shift</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {advModalOpen && (
        <div className="bb-modal-backdrop" onClick={() => setAdvModalOpen(false)}>
          <div className="bb-modal-card" style={{ maxWidth: 420 }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <strong style={{ fontSize: 15 }}>Record Staff Advance</strong>
              <button onClick={() => setAdvModalOpen(false)} style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--bb-text-muted)' }}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveAdvance} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div>
                <label className="bb-label">Staff Member</label>
                <select className="bb-input" value={advStaffId} onChange={e => setAdvStaffId(e.target.value)}>
                  {staffList.map(s => (
                    <option key={s.id} value={s.id}>{s.empCode} · {s.name}</option>
                  ))}
                </select>
              </div>
              <div className="bb-grid-2">
                <div>
                  <label className="bb-label">Amount (₹)</label>
                  <input type="number" className="bb-input" required value={advAmount} onChange={e => setAdvAmount(e.target.value)} />
                </div>
                <div>
                  <label className="bb-label">Payment Mode</label>
                  <select className="bb-input" value={advMethod} onChange={e => setAdvMethod(e.target.value as 'CASH' | 'UPI')}>
                    <option value="CASH">CASH</option>
                    <option value="UPI">UPI</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="bb-label">Note / Reason</label>
                <input className="bb-input" value={advNote} onChange={e => setAdvNote(e.target.value)} />
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, cursor: 'pointer' }}>
                <input type="checkbox" checked={advPostExpense} onChange={e => setAdvPostExpense(e.target.checked)} />
                Also post to Shop Expenses / Cash Till
              </label>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 6 }}>
                <button type="button" className="bb-btn bb-btn-outline" onClick={() => setAdvModalOpen(false)}>Cancel</button>
                <button type="submit" className="bb-btn bb-btn-primary">Save Advance</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
