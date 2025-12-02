
import React, { useState, useEffect, useMemo } from 'react';
import { Card, Button, Input, Select, Badge } from './components/UI';
import { Member, Transaction, BankState, GradeLevel, ALL_GRADES, TransactionType, MemberRole, FixedDeposit } from './types';
import { analyzeStudentFinances } from './services/geminiService';
import { 
  Users, 
  Landmark, 
  Settings as SettingsIcon, 
  LayoutDashboard, 
  ArrowUpRight, 
  ArrowDownLeft, 
  Search, 
  Plus, 
  History,
  Sparkles,
  Wallet,
  GraduationCap,
  Briefcase,
  User,
  PiggyBank,
  Clock,
  Calendar,
  PieChart,
  BarChart3,
  X,
  FileText,
  Calculator,
  CheckCircle2,
  AlertCircle,
  Heart,
  Coins,
  TrendingUp,
  ClipboardList,
  Filter,
  Trash2
} from 'lucide-react';

// --- Constants & Init State ---
const INITIAL_STATE: BankState = {
  members: [],
  transactions: [],
  settings: {
    depositInterestRate: 0.50,
    loanInterestRate: 2.00,
    shareDividendRate: 3.50, // Default dividend rate
    fixedDepositRates: {
      3: 1.50,
      6: 1.75,
      12: 2.25,
      24: 2.75,
      36: 3.00
    }
  }
};

const STORAGE_KEY = 'school_bank_db_v4';
const CSR_POOL_ID = 'CSR_POOL_SYSTEM'; // Virtual ID for global CSR operations

// --- Helper Functions ---
const formatCurrency = (amount: number) => {
  return new Intl.NumberFormat('th-TH', { style: 'currency', currency: 'THB' }).format(amount);
};

const formatDate = (dateString: string) => {
  return new Date(dateString).toLocaleDateString('th-TH', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
};

const generateId = () => Math.random().toString(36).substring(2, 9);

// Helper to get week number
const getWeekNumber = (d: Date) => {
    d = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
    d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
    const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
    return [d.getUTCFullYear(), weekNo];
};

export default function App() {
  // --- State ---
  const [activeTab, setActiveTab] = useState<'dashboard' | 'members' | 'bank' | 'settings' | 'reports'>('dashboard');
  const [state, setState] = useState<BankState>(INITIAL_STATE);
  const [isLoaded, setIsLoaded] = useState(false);
  
  // Global View Member State (Lifted from MembersView)
  const [viewMember, setViewMember] = useState<Member | null>(null);

  // Global Bank Selected Member (Lifted from BankSystemView to allow deep linking)
  const [bankSelectedMember, setBankSelectedMember] = useState<Member | null>(null);

  // Load data & Migrate if necessary
  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        
        // Data Migration
        const migratedMembers = parsed.members ? parsed.members.map((m: any) => ({
          ...m,
          fixedDeposits: Array.isArray(m.fixedDeposits) ? m.fixedDeposits : [],
          csrBalance: m.csrBalance !== undefined ? m.csrBalance : 0,
          shareBalance: m.shareBalance !== undefined ? m.shareBalance : 0
        })) : [];
        
        setState({
           ...INITIAL_STATE, 
           ...parsed,
           members: migratedMembers.length > 0 ? migratedMembers : parsed.members || [],
           settings: {
             ...INITIAL_STATE.settings,
             ...parsed.settings
           }
        });

      } catch (e) {
        console.error("Failed to load data", e);
      }
    }
    setIsLoaded(true);
  }, []);

  // Save data
  useEffect(() => {
    if (isLoaded) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
  }, [state, isLoaded]);

  // --- Actions ---
  const addMember = (member: Omit<Member, 'id' | 'createdAt' | 'balance' | 'loanBalance' | 'fixedDeposits' | 'csrBalance' | 'shareBalance'>) => {
    const newMember: Member = {
      ...member,
      id: generateId(),
      balance: 0,
      loanBalance: 0,
      csrBalance: 0,
      shareBalance: 0,
      fixedDeposits: [],
      createdAt: new Date().toISOString()
    };
    setState(prev => ({ ...prev, members: [...prev.members, newMember] }));
  };

  const deleteMember = (memberId: string) => {
    if (window.confirm("คุณแน่ใจหรือไม่ที่จะลบสมาชิกรายนี้ออกจากระบบ? \n\nคำเตือน: ข้อมูลการเงินทั้งหมดของสมาชิกนี้จะถูกลบและไม่สามารถกู้คืนได้")) {
      // Close modal if looking at this member
      if (viewMember?.id === memberId) setViewMember(null);
      if (bankSelectedMember?.id === memberId) setBankSelectedMember(null);

      setState(prev => ({
        ...prev,
        members: prev.members.filter(m => m.id !== memberId),
        // Optionally keep transactions for audit or remove them. 
        // Here we keep them but they become orphaned (no valid memberId link) which is safer for historical sums.
        // transactions: prev.transactions.filter(t => t.memberId !== memberId) 
      }));
      
      alert("ลบสมาชิกเรียบร้อยแล้ว");
    }
  };

  const processTransaction = (memberId: string, type: TransactionType, amount: number, note?: string) => {
    // Handle System/Anonymous CSR
    if (memberId === CSR_POOL_ID) {
         const transaction: Transaction = {
          id: generateId(),
          memberId: CSR_POOL_ID,
          type,
          amount,
          timestamp: new Date().toISOString(),
          note
        };
        setState(prev => ({
          ...prev,
          transactions: [transaction, ...prev.transactions]
        }));
        alert("ทำรายการกองทุน CSR สำเร็จ");
        return;
    }

    const memberIndex = state.members.findIndex(m => m.id === memberId);
    if (memberIndex === -1) return;

    const member = state.members[memberIndex];
    let newBalance = member.balance;
    let newLoan = member.loanBalance;
    let newCsr = member.csrBalance;
    let newShare = member.shareBalance;

    if (type === 'WITHDRAW' && member.balance < amount) {
      alert("ยอดเงินไม่เพียงพอ!");
      return;
    }
    
    if (type === 'SHARE_SELL' && member.shareBalance < amount) {
        alert("ยอดเงินหุ้นไม่เพียงพอ!");
        return;
    }

    if (type === 'DEPOSIT') newBalance += amount;
    if (type === 'WITHDRAW') newBalance -= amount;
    if (type === 'LOAN') newLoan += amount;
    if (type === 'LOAN_PAYMENT') newLoan = Math.max(0, newLoan - amount);
    if (type === 'CSR_DONATE') newCsr += amount;
    // For Member CSR Withdraw, we reduce their tracked contribution
    if (type === 'CSR_WITHDRAW') newCsr = Math.max(0, newCsr - amount);
    
    if (type === 'SHARE_BUY') newShare += amount;
    if (type === 'SHARE_SELL') newShare -= amount;

    const transaction: Transaction = {
      id: generateId(),
      memberId,
      type,
      amount,
      timestamp: new Date().toISOString(),
      note
    };

    const updatedMembers = [...state.members];
    updatedMembers[memberIndex] = { 
        ...member, 
        balance: newBalance, 
        loanBalance: newLoan,
        csrBalance: newCsr,
        shareBalance: newShare
    };

    setState(prev => ({
      ...prev,
      members: updatedMembers,
      transactions: [transaction, ...prev.transactions]
    }));
    
    alert("ทำรายการสำเร็จ");
  };

  const openFixedDeposit = (memberId: string, amount: number, durationMonths: number, interestRate: number) => {
    const memberIndex = state.members.findIndex(m => m.id === memberId);
    if (memberIndex === -1) return;
    
    const startDate = new Date();
    const maturityDate = new Date(startDate);
    maturityDate.setMonth(startDate.getMonth() + durationMonths);

    const newDeposit: FixedDeposit = {
      id: generateId(),
      amount,
      startDate: startDate.toISOString(),
      durationMonths,
      interestRate,
      maturityDate: maturityDate.toISOString(),
      status: 'ACTIVE'
    };

    const transaction: Transaction = {
      id: generateId(),
      memberId,
      type: 'FIXED_DEPOSIT_OPEN',
      amount,
      timestamp: startDate.toISOString(),
      note: `ฝากประจำ ${durationMonths} เดือน @ ${interestRate}%`
    };

    const updatedMembers = [...state.members];
    updatedMembers[memberIndex] = { 
      ...updatedMembers[memberIndex], 
      fixedDeposits: [...updatedMembers[memberIndex].fixedDeposits, newDeposit] 
    };

    setState(prev => ({
      ...prev,
      members: updatedMembers,
      transactions: [transaction, ...prev.transactions]
    }));

    alert("เปิดบัญชีฝากประจำเรียบร้อยแล้ว");
  };

  const closeFixedDeposit = (memberId: string, depositId: string) => {
    const memberIndex = state.members.findIndex(m => m.id === memberId);
    if (memberIndex === -1) return;

    const member = state.members[memberIndex];
    const depositIndex = member.fixedDeposits.findIndex(d => d.id === depositId);
    if (depositIndex === -1) return;

    const deposit = member.fixedDeposits[depositIndex];
    if (deposit.status === 'CLOSED') return;

    const interest = deposit.amount * (deposit.interestRate / 100) * (deposit.durationMonths / 12);
    const totalPayout = deposit.amount + interest;

    const updatedDeposits = [...member.fixedDeposits];
    updatedDeposits[depositIndex] = { ...deposit, status: 'CLOSED' };

    const transaction: Transaction = {
      id: generateId(),
      memberId,
      type: 'FIXED_DEPOSIT_CLOSE',
      amount: totalPayout,
      timestamp: new Date().toISOString(),
      note: `ถอนฝากประจำ (เงินต้น ${deposit.amount} + ดอกเบี้ย ${interest.toFixed(2)})`
    };

    const updatedMembers = [...state.members];
    updatedMembers[memberIndex] = { 
      ...member, 
      fixedDeposits: updatedDeposits,
      balance: member.balance + totalPayout 
    };

    setState(prev => ({
      ...prev,
      members: updatedMembers,
      transactions: [transaction, ...prev.transactions]
    }));

    alert(`ปิดบัญชีสำเร็จ รับเงินรวม ${formatCurrency(totalPayout)} เข้าบัญชีออมทรัพย์`);
  };

  const updateSettings = (key: string, value: any) => {
    setState(prev => ({
      ...prev,
      settings: { ...prev.settings, [key]: value }
    }));
  };

  const handleGoToTransaction = (member: Member) => {
    setBankSelectedMember(member);
    setActiveTab('bank');
    setViewMember(null);
  };

  // --- Views ---
  
  const DashboardView = () => {
    const [statTab, setStatTab] = useState<MemberRole>('STUDENT');
    const [showCsrModal, setShowCsrModal] = useState(false);

    // Calculations
    const totalDeposits = state.members.reduce((acc, m) => acc + m.balance, 0);
    const totalFixed = state.members.reduce((acc, m) => acc + m.fixedDeposits.filter(d => d.status === 'ACTIVE').reduce((sum, d) => sum + d.amount, 0), 0);
    const totalLoans = state.members.reduce((acc, m) => acc + m.loanBalance, 0);
    const totalShares = state.members.reduce((acc, m) => acc + (m.shareBalance || 0), 0);
    
    // Global CSR Calculation (From Transactions)
    const totalCsrIn = state.transactions.filter(t => t.type === 'CSR_DONATE').reduce((sum, t) => sum + t.amount, 0);
    const totalCsrOut = state.transactions.filter(t => t.type === 'CSR_WITHDRAW').reduce((sum, t) => sum + t.amount, 0);
    const totalCsrBalance = totalCsrIn - totalCsrOut;

    // "Net Worth" or Total Remaining Balance: Shares + Deposits (Savings+Fixed) - Debt
    const netWorth = (totalDeposits + totalFixed + totalShares) - totalLoans;
    
    // Group Stats Calculation
    const groupStats = useMemo(() => {
        const stats: Record<string, { count: number, savings: number, fixed: number, loan: number, share: number, role: MemberRole }> = {};
        
        state.members.forEach(m => {
            if (!stats[m.group]) {
                stats[m.group] = { count: 0, savings: 0, fixed: 0, loan: 0, share: 0, role: m.role };
            }
            stats[m.group].count += 1;
            stats[m.group].savings += m.balance;
            stats[m.group].loan += m.loanBalance;
            stats[m.group].share += (m.shareBalance || 0);
            stats[m.group].fixed += m.fixedDeposits.filter(d => d.status === 'ACTIVE').reduce((sum, d) => sum + d.amount, 0);
        });
        
        return Object.entries(stats).sort(([a], [b]) => a.localeCompare(b));
    }, [state.members]);

    const filteredStats = groupStats.filter(([_, data]) => data.role === statTab);

    return (
      <div className="space-y-6">
        <h2 className="text-2xl font-bold text-slate-800">ภาพรวมธนาคาร</h2>
        
        {/* Main Stats Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-4">
          <Card className="p-4 border-l-4 border-l-emerald-600 bg-white">
             <div className="text-xs text-slate-500 mb-1 uppercase tracking-wider">ยอดเงินคงเหลือสุทธิ</div>
             <div className="text-2xl font-bold text-emerald-700">{formatCurrency(netWorth)}</div>
             <div className="text-[10px] text-slate-400 mt-1">หุ้น + ฝาก - หนี้สิน</div>
          </Card>
          <Card className="p-4 border-l-4 border-l-blue-500">
            <div className="text-xs text-slate-500 mb-1">เงินฝากออมทรัพย์</div>
            <div className="text-xl font-bold text-slate-800">{formatCurrency(totalDeposits)}</div>
          </Card>
          <Card className="p-4 border-l-4 border-l-amber-500">
            <div className="text-xs text-slate-500 mb-1">เงินหุ้นรวม</div>
            <div className="text-xl font-bold text-slate-800">{formatCurrency(totalShares)}</div>
          </Card>
          <Card className="p-4 border-l-4 border-l-indigo-500">
            <div className="text-xs text-slate-500 mb-1">เงินฝากประจำ</div>
            <div className="text-xl font-bold text-slate-800">{formatCurrency(totalFixed)}</div>
          </Card>
          <Card className="p-4 border-l-4 border-l-rose-500">
            <div className="text-xs text-slate-500 mb-1">หนี้สินรวม</div>
            <div className="text-xl font-bold text-slate-800">{formatCurrency(totalLoans)}</div>
          </Card>
          
          {/* Clickable CSR Card */}
          <Card 
            className="p-4 border-l-4 border-l-pink-500 cursor-pointer hover:shadow-md transition-all group relative overflow-hidden"
            onClick={() => setShowCsrModal(true)}
          >
            <div className="relative z-10">
                <div className="text-xs text-slate-500 mb-1 flex items-center gap-1 group-hover:text-pink-600">
                    กองทุน CSR <ArrowUpRight className="w-3 h-3" />
                </div>
                <div className="text-xl font-bold text-slate-800">{formatCurrency(totalCsrBalance)}</div>
            </div>
            <Heart className="absolute -bottom-2 -right-2 w-12 h-12 text-pink-100 group-hover:text-pink-200 transition-colors" />
          </Card>
        </div>

        {/* CSR Manager Modal */}
        {showCsrModal && (
            <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
                <Card className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-white">
                    <div className="p-6 border-b border-slate-100 flex justify-between items-start">
                        <div>
                            <h3 className="text-xl font-bold text-pink-700 flex items-center gap-2">
                                <Heart className="w-6 h-6 fill-pink-600" /> จัดการกองทุน CSR
                            </h3>
                            <p className="text-sm text-slate-500">ระบบบริหารเงินบริจาคเพื่อสาธารณประโยชน์</p>
                        </div>
                        <button onClick={() => setShowCsrModal(false)} className="text-slate-400 hover:text-slate-600">
                            <X className="w-6 h-6" />
                        </button>
                    </div>
                    
                    <div className="p-6 bg-pink-50 border-b border-pink-100 flex flex-col sm:flex-row justify-between items-center gap-4">
                        <div>
                            <div className="text-sm text-pink-800">ยอดเงินกองทุนคงเหลือ</div>
                            <div className="text-3xl font-bold text-pink-700">{formatCurrency(totalCsrBalance)}</div>
                        </div>
                        <div className="flex gap-2 w-full sm:w-auto">
                            <CSRQuickAction type="CSR_DONATE" onProcess={processTransaction} />
                            <CSRQuickAction type="CSR_WITHDRAW" onProcess={processTransaction} />
                        </div>
                    </div>

                    <div className="flex-1 overflow-y-auto p-0">
                        <table className="w-full text-sm text-left">
                            <thead className="bg-slate-50 sticky top-0">
                                <tr>
                                    <th className="px-6 py-3 font-medium text-slate-600">วันที่</th>
                                    <th className="px-6 py-3 font-medium text-slate-600">รายการ / ผู้บริจาค / ผู้รับ</th>
                                    <th className="px-6 py-3 font-medium text-slate-600 text-right">จำนวนเงิน</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {state.transactions
                                    .filter(t => ['CSR_DONATE', 'CSR_WITHDRAW'].includes(t.type))
                                    .map(t => {
                                        const member = state.members.find(m => m.id === t.memberId);
                                        return (
                                            <tr key={t.id} className="hover:bg-slate-50">
                                                <td className="px-6 py-3 text-slate-500">{formatDate(t.timestamp)}</td>
                                                <td className="px-6 py-3">
                                                    <div className="font-medium text-slate-700">
                                                        {t.type === 'CSR_DONATE' ? 'รับเงินบริจาค' : 'เบิกจ่ายเงินทุน'}
                                                    </div>
                                                    <div className="text-xs text-slate-500 flex items-center gap-1">
                                                        {member ? (
                                                            <>
                                                                สมาชิก: 
                                                                <button 
                                                                    onClick={() => setViewMember(member)}
                                                                    className="text-blue-600 hover:underline hover:text-blue-800 font-medium ml-1"
                                                                >
                                                                    {member.fullName}
                                                                </button>
                                                            </>
                                                        ) : 'ธุรกรรมกองทุนส่วนกลาง'}
                                                    </div>
                                                    {t.note && <div className="text-xs text-slate-400 italic">{t.note}</div>}
                                                </td>
                                                <td className={`px-6 py-3 text-right font-bold ${t.type === 'CSR_DONATE' ? 'text-emerald-600' : 'text-rose-600'}`}>
                                                    {t.type === 'CSR_DONATE' ? '+' : '-'}{formatCurrency(t.amount)}
                                                </td>
                                            </tr>
                                        );
                                    })}
                            </tbody>
                        </table>
                    </div>
                </Card>
            </div>
        )}

        {/* Detailed Stats by Group */}
        <Card className="p-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-6 gap-4">
                <h3 className="font-bold text-lg flex items-center gap-2">
                    <BarChart3 className="w-5 h-5 text-slate-500" /> 
                    สรุปข้อมูลแยกตามกลุ่ม
                </h3>
                <div className="flex bg-slate-100 p-1 rounded-lg">
                    <button 
                        onClick={() => setStatTab('STUDENT')}
                        className={`px-3 py-1.5 text-sm font-medium rounded-md transition-all ${statTab === 'STUDENT' ? 'bg-white shadow text-blue-700' : 'text-slate-500 hover:text-slate-700'}`}
                    >ระดับชั้นเรียน</button>
                    <button 
                        onClick={() => setStatTab('TEACHER')}
                        className={`px-3 py-1.5 text-sm font-medium rounded-md transition-all ${statTab === 'TEACHER' ? 'bg-white shadow text-purple-700' : 'text-slate-500 hover:text-slate-700'}`}
                    >ครู/บุคลากร</button>
                    <button 
                        onClick={() => setStatTab('OCCUPATION')}
                        className={`px-3 py-1.5 text-sm font-medium rounded-md transition-all ${statTab === 'OCCUPATION' ? 'bg-white shadow text-amber-700' : 'text-slate-500 hover:text-slate-700'}`}
                    >กลุ่มอาชีพ</button>
                </div>
            </div>
            
            <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                    <thead>
                        <tr className="bg-slate-50 border-b border-slate-200">
                            <th className="px-4 py-3 font-semibold text-slate-700">{statTab === 'STUDENT' ? 'ระดับชั้น' : statTab === 'TEACHER' ? 'แผนก/ตำแหน่ง' : 'ชื่อกลุ่ม'}</th>
                            <th className="px-4 py-3 font-semibold text-slate-700 text-center">สมาชิก</th>
                            <th className="px-4 py-3 font-semibold text-slate-700 text-right">หุ้น</th>
                            <th className="px-4 py-3 font-semibold text-slate-700 text-right">ออมทรัพย์</th>
                            <th className="px-4 py-3 font-semibold text-slate-700 text-right">ฝากประจำ</th>
                            <th className="px-4 py-3 font-semibold text-slate-700 text-right">หนี้สิน</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {filteredStats.map(([groupName, data]) => (
                            <tr key={groupName} className="hover:bg-slate-50">
                                <td className="px-4 py-3 font-medium text-slate-800">{groupName}</td>
                                <td className="px-4 py-3 text-center text-slate-600">{data.count}</td>
                                <td className="px-4 py-3 text-right text-amber-600 font-medium">{formatCurrency(data.share)}</td>
                                <td className="px-4 py-3 text-right text-emerald-600 font-medium">{formatCurrency(data.savings)}</td>
                                <td className="px-4 py-3 text-right text-indigo-600 font-medium">{formatCurrency(data.fixed)}</td>
                                <td className="px-4 py-3 text-right text-rose-600 font-medium">{data.loan > 0 ? formatCurrency(data.loan) : '-'}</td>
                            </tr>
                        ))}
                        {filteredStats.length === 0 && (
                            <tr>
                                <td colSpan={6} className="text-center py-8 text-slate-400">ไม่มีข้อมูลสำหรับกลุ่มนี้</td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>
        </Card>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
           <Card className="p-6">
              <h3 className="font-bold text-lg mb-4 flex items-center gap-2">
                 <History className="w-5 h-5 text-slate-500" /> 
                 รายการเคลื่อนไหวล่าสุด
              </h3>
              <div className="space-y-3">
                 {state.transactions.slice(0, 5).map(t => {
                   const member = state.members.find(m => m.id === t.memberId);
                   const isPositive = ['DEPOSIT', 'LOAN', 'FIXED_DEPOSIT_OPEN', 'CSR_DONATE', 'SHARE_BUY'].includes(t.type);
                   return (
                     <div key={t.id} className="flex justify-between items-center p-3 bg-slate-50 rounded-lg">
                        <div>
                           <div className="font-medium text-sm">
                             {t.type === 'DEPOSIT' && 'ฝากออมทรัพย์'}
                             {t.type === 'WITHDRAW' && 'ถอนเงิน'}
                             {t.type === 'LOAN' && 'กู้ยืมเงิน'}
                             {t.type === 'LOAN_PAYMENT' && 'ชำระหนี้'}
                             {t.type === 'SHARE_BUY' && 'ซื้อหุ้นเพิ่ม'}
                             {t.type === 'SHARE_SELL' && 'ขายคืนหุ้น'}
                             {t.type === 'FIXED_DEPOSIT_OPEN' && 'เปิดฝากประจำ'}
                             {t.type === 'FIXED_DEPOSIT_CLOSE' && 'ถอนฝากประจำ'}
                             {t.type === 'CSR_DONATE' && 'รับเงินบริจาค'}
                             {t.type === 'CSR_WITHDRAW' && 'ถอนเงินบริจาค'}
                           </div>
                           <div className="text-xs text-slate-500 flex items-center gap-1">
                              {member ? (
                                <>
                                    {member.role === 'STUDENT' && <GraduationCap className="w-3 h-3"/>}
                                    {member.role === 'TEACHER' && <User className="w-3 h-3"/>}
                                    {member.role === 'OCCUPATION' && <Briefcase className="w-3 h-3"/>}
                                    {member.fullName}
                                </>
                              ) : 'ส่วนกลาง / ระบบ'}
                           </div>
                           {t.note && <div className="text-xs text-slate-400 mt-0.5">{t.note}</div>}
                        </div>
                        <div className={`font-bold ${isPositive ? 'text-emerald-600' : 'text-rose-600'}`}>
                           {isPositive ? '+' : '-'}{formatCurrency(t.amount)}
                        </div>
                     </div>
                   );
                 })}
                 {state.transactions.length === 0 && <div className="text-center text-slate-400 py-4">ยังไม่มีรายการ</div>}
              </div>
           </Card>
           
           <Card className="p-6">
              <h3 className="font-bold text-lg mb-4 flex items-center gap-2">
                 <SettingsIcon className="w-5 h-5 text-slate-500" /> 
                 อัตราดอกเบี้ย & ปันผล
              </h3>
              <div className="space-y-3">
                 <div className="flex justify-between items-center p-3 bg-amber-50 rounded-lg border border-amber-100">
                    <span className="font-medium text-amber-800">เงินปันผลหุ้น (Share Dividend)</span>
                    <span className="font-bold text-amber-700">{state.settings.shareDividendRate}%</span>
                 </div>
                 <div className="flex justify-between items-center p-3 bg-blue-50 rounded-lg border border-blue-100">
                    <span className="font-medium text-blue-800">ออมทรัพย์ (Savings)</span>
                    <span className="font-bold text-blue-700">{state.settings.depositInterestRate}%</span>
                 </div>
                 <div className="flex justify-between items-center p-3 bg-indigo-50 rounded-lg border border-indigo-100">
                    <span className="font-medium text-indigo-800">ฝากประจำ 12 เดือน</span>
                    <span className="font-bold text-indigo-700">{state.settings.fixedDepositRates[12]}%</span>
                 </div>
                 <div className="flex justify-between items-center p-3 bg-orange-50 rounded-lg border border-orange-100">
                    <span className="font-medium text-orange-800">เงินกู้ยืม (Loan)</span>
                    <span className="font-bold text-orange-700">{state.settings.loanInterestRate}%</span>
                 </div>
              </div>
           </Card>
        </div>
      </div>
    );
  };

  // Sub-component for Global CSR Actions
  const CSRQuickAction = ({ type, onProcess }: { type: 'CSR_DONATE' | 'CSR_WITHDRAW', onProcess: any }) => {
      const [open, setOpen] = useState(false);
      const [amt, setAmt] = useState('');
      const [note, setNote] = useState('');

      const handleSubmit = () => {
          if (!amt) return;
          const label = type === 'CSR_DONATE' ? 'ผู้บริจาค' : 'ผู้รับ/โครงการ';
          const finalNote = note ? `${label}: ${note}` : `${label}: ไม่ระบุ`;
          onProcess(CSR_POOL_ID, type, parseFloat(amt), finalNote);
          setAmt('');
          setNote('');
          setOpen(false);
      };

      if (!open) {
          return (
              <Button 
                variant={type === 'CSR_DONATE' ? 'success' : 'danger'} 
                onClick={() => setOpen(true)}
                className="w-full sm:w-auto text-sm"
              >
                 {type === 'CSR_DONATE' ? 'รับบริจาค' : 'เบิกจ่าย'}
              </Button>
          );
      }

      return (
          <div className="flex flex-col gap-2 bg-white p-2 rounded border shadow-sm absolute top-16 right-6 z-20 w-64">
              <input type="number" placeholder="จำนวนเงิน" className="border p-1 rounded text-sm" value={amt} onChange={e => setAmt(e.target.value)} />
              <input type="text" placeholder={type === 'CSR_DONATE' ? "ชื่อผู้บริจาค" : "โครงการ/ผู้รับ"} className="border p-1 rounded text-sm" value={note} onChange={e => setNote(e.target.value)} />
              <div className="flex gap-1">
                  <Button size="sm" onClick={handleSubmit} className="flex-1 text-xs">{type === 'CSR_DONATE' ? 'รับ' : 'จ่าย'}</Button>
                  <Button size="sm" variant="secondary" onClick={() => setOpen(false)} className="text-xs">ยกเลิก</Button>
              </div>
          </div>
      );
  };

  const ReportsView = () => {
    const [reportType, setReportType] = useState<'DAILY' | 'WEEKLY' | 'MONTHLY'>('DAILY');
    const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]); // YYYY-MM-DD
    const [selectedMonth, setSelectedMonth] = useState(new Date().toISOString().slice(0, 7)); // YYYY-MM
    const [sortMode, setSortMode] = useState<'GROUP' | 'AMOUNT'>('AMOUNT');

    const reportData = useMemo(() => {
        const stats: Record<string, { group: string, total: number, count: number }> = {};
        const rangeLabel = reportType === 'DAILY' ? formatDate(selectedDate) :
                          reportType === 'MONTHLY' ? new Date(selectedMonth).toLocaleDateString('th-TH', { month: 'long', year: 'numeric' }) :
                          'สัปดาห์ที่เลือก';

        // Filter transactions based on selected range
        const filteredTx = state.transactions.filter(t => {
            if (t.type !== 'DEPOSIT') return false;
            const txDate = new Date(t.timestamp);
            
            if (reportType === 'DAILY') {
                return t.timestamp.startsWith(selectedDate);
            } else if (reportType === 'MONTHLY') {
                return t.timestamp.startsWith(selectedMonth);
            } else if (reportType === 'WEEKLY') {
                // Approximate weekly logic based on selectedDate's week
                const selDateObj = new Date(selectedDate);
                const [selYear, selWeek] = getWeekNumber(selDateObj);
                const [txYear, txWeek] = getWeekNumber(txDate);
                return selYear === txYear && selWeek === txWeek;
            }
            return false;
        });

        // Aggregate
        filteredTx.forEach(t => {
            const member = state.members.find(m => m.id === t.memberId);
            if (member) {
                if (!stats[member.group]) {
                    stats[member.group] = { group: member.group, total: 0, count: 0 };
                }
                stats[member.group].total += t.amount;
                stats[member.group].count += 1;
            }
        });

        // Convert to array and sort
        const result = Object.values(stats);
        if (sortMode === 'AMOUNT') {
            result.sort((a, b) => b.total - a.total);
        } else {
            result.sort((a, b) => a.group.localeCompare(b.group));
        }

        const grandTotal = result.reduce((sum, item) => sum + item.total, 0);

        return { data: result, grandTotal, rangeLabel };
    }, [state.transactions, state.members, reportType, selectedDate, selectedMonth, sortMode]);

    return (
        <div className="space-y-6">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <h2 className="text-2xl font-bold text-slate-800 flex items-center gap-2">
                    <ClipboardList className="w-8 h-8 text-blue-600" /> รายงานสรุปเงินฝาก
                </h2>
                <div className="flex bg-white rounded-lg shadow-sm border border-slate-200 p-1">
                     <button onClick={() => setReportType('DAILY')} className={`px-4 py-2 text-sm font-medium rounded-md ${reportType === 'DAILY' ? 'bg-blue-50 text-blue-700' : 'text-slate-500 hover:text-slate-700'}`}>รายวัน</button>
                     <button onClick={() => setReportType('WEEKLY')} className={`px-4 py-2 text-sm font-medium rounded-md ${reportType === 'WEEKLY' ? 'bg-blue-50 text-blue-700' : 'text-slate-500 hover:text-slate-700'}`}>รายสัปดาห์</button>
                     <button onClick={() => setReportType('MONTHLY')} className={`px-4 py-2 text-sm font-medium rounded-md ${reportType === 'MONTHLY' ? 'bg-blue-50 text-blue-700' : 'text-slate-500 hover:text-slate-700'}`}>รายเดือน</button>
                </div>
            </div>

            <Card className="p-6">
                <div className="flex flex-col md:flex-row gap-4 mb-6 items-end">
                    <div className="flex-1">
                        <label className="block text-sm font-medium text-slate-700 mb-1">เลือกช่วงเวลา</label>
                        {reportType === 'MONTHLY' ? (
                            <input 
                                type="month" 
                                className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                                value={selectedMonth}
                                onChange={(e) => setSelectedMonth(e.target.value)}
                            />
                        ) : (
                            <div className="flex gap-2 items-center">
                                <input 
                                    type="date" 
                                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                                    value={selectedDate}
                                    onChange={(e) => setSelectedDate(e.target.value)}
                                />
                                {reportType === 'WEEKLY' && <span className="text-xs text-slate-500 whitespace-nowrap">(เลือกวันในสัปดาห์)</span>}
                            </div>
                        )}
                    </div>
                    <div className="flex-1">
                         <label className="block text-sm font-medium text-slate-700 mb-1">เรียงลำดับ</label>
                         <div className="flex bg-slate-100 rounded-lg p-1">
                             <button onClick={() => setSortMode('AMOUNT')} className={`flex-1 py-1.5 text-xs font-medium rounded ${sortMode === 'AMOUNT' ? 'bg-white shadow text-slate-800' : 'text-slate-500'}`}>ยอดเงินมากสุด</button>
                             <button onClick={() => setSortMode('GROUP')} className={`flex-1 py-1.5 text-xs font-medium rounded ${sortMode === 'GROUP' ? 'bg-white shadow text-slate-800' : 'text-slate-500'}`}>ชื่อกลุ่ม/ห้อง</button>
                         </div>
                    </div>
                </div>

                <div className="bg-blue-50 p-4 rounded-xl border border-blue-100 mb-6 flex justify-between items-center">
                    <div>
                        <div className="text-sm text-blue-800">ยอดเงินฝากรวม ({reportData.rangeLabel})</div>
                        <div className="text-3xl font-bold text-blue-700">{formatCurrency(reportData.grandTotal)}</div>
                    </div>
                    <PiggyBank className="w-10 h-10 text-blue-200" />
                </div>

                {reportData.data.length > 0 ? (
                    <div className="space-y-4">
                        {reportData.data.map((item, index) => {
                            const percent = (item.total / reportData.grandTotal) * 100;
                            return (
                                <div key={item.group} className="relative">
                                    <div className="flex justify-between items-end mb-1 text-sm">
                                        <div className="font-bold text-slate-700 flex items-center gap-2">
                                            <span className="w-5 h-5 bg-slate-200 rounded-full flex items-center justify-center text-xs text-slate-600">{index + 1}</span>
                                            {item.group}
                                        </div>
                                        <div className="text-right">
                                            <div className="font-bold text-slate-800">{formatCurrency(item.total)}</div>
                                            <div className="text-xs text-slate-400">{item.count} รายการ</div>
                                        </div>
                                    </div>
                                    <div className="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden">
                                        <div 
                                            className="bg-blue-500 h-2.5 rounded-full" 
                                            style={{ width: `${percent}%` }}
                                        ></div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                ) : (
                    <div className="text-center py-12 text-slate-400 flex flex-col items-center">
                        <FileText className="w-12 h-12 mb-2 opacity-20" />
                        <p>ไม่มีข้อมูลการฝากเงินในช่วงเวลานี้</p>
                    </div>
                )}
            </Card>
        </div>
    );
  };

  const MembersView = () => {
    const [showAddModal, setShowAddModal] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');
    const [filterRole, setFilterRole] = useState<'ALL' | MemberRole>('ALL');
    
    // Form State
    const [formData, setFormData] = useState({ 
      fullName: '', 
      displayId: '', 
      role: 'STUDENT' as MemberRole, 
      group: 'ป.1' 
    });

    const filteredMembers = state.members.filter(m => {
       const matchesSearch = m.fullName.toLowerCase().includes(searchTerm.toLowerCase()) || m.displayId.includes(searchTerm);
       const matchesRole = filterRole === 'ALL' || m.role === filterRole;
       return matchesSearch && matchesRole;
    });

    const handleSubmit = (e: React.FormEvent) => {
       e.preventDefault();
       if(!formData.fullName || !formData.displayId) return;
       addMember(formData);
       setShowAddModal(false);
       setFormData({ fullName: '', displayId: '', role: 'STUDENT', group: 'ป.1' });
    };

    const handleRoleChange = (role: MemberRole) => {
       setFormData({
          ...formData,
          role,
          group: role === 'STUDENT' ? 'ป.1' : (role === 'TEACHER' ? 'ครูประจำการ' : 'กลุ่มอาชีพ')
       });
    };

    return (
      <div className="space-y-6">
         <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <h2 className="text-2xl font-bold text-slate-800">รายชื่อสมาชิก</h2>
            <Button onClick={() => setShowAddModal(true)}>
               <Plus className="w-4 h-4" /> เพิ่มสมาชิกใหม่
            </Button>
         </div>

         <div className="flex flex-col sm:flex-row gap-4">
             {/* Filter Tabs */}
             <div className="flex bg-white p-1 rounded-lg border border-slate-200 shadow-sm overflow-x-auto">
                <button 
                  onClick={() => setFilterRole('ALL')}
                  className={`px-4 py-2 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${filterRole === 'ALL' ? 'bg-slate-100 text-slate-900' : 'text-slate-500 hover:text-slate-700'}`}
                >
                  ทั้งหมด
                </button>
                <button 
                  onClick={() => setFilterRole('STUDENT')}
                  className={`px-4 py-2 rounded-md text-sm font-medium transition-colors whitespace-nowrap flex items-center gap-2 ${filterRole === 'STUDENT' ? 'bg-blue-50 text-blue-700' : 'text-slate-500 hover:text-slate-700'}`}
                >
                  <GraduationCap className="w-4 h-4" /> นักเรียน
                </button>
                <button 
                  onClick={() => setFilterRole('TEACHER')}
                  className={`px-4 py-2 rounded-md text-sm font-medium transition-colors whitespace-nowrap flex items-center gap-2 ${filterRole === 'TEACHER' ? 'bg-purple-50 text-purple-700' : 'text-slate-500 hover:text-slate-700'}`}
                >
                  <User className="w-4 h-4" /> ครู/บุคลากร
                </button>
                <button 
                  onClick={() => setFilterRole('OCCUPATION')}
                  className={`px-4 py-2 rounded-md text-sm font-medium transition-colors whitespace-nowrap flex items-center gap-2 ${filterRole === 'OCCUPATION' ? 'bg-amber-50 text-amber-700' : 'text-slate-500 hover:text-slate-700'}`}
                >
                  <Briefcase className="w-4 h-4" /> กลุ่มอาชีพ
                </button>
             </div>

             <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5" />
                <input 
                   type="text" 
                   placeholder="ค้นหาชื่อ หรือ เลขประจำตัว..." 
                   className="w-full pl-10 pr-4 py-2 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500"
                   value={searchTerm}
                   onChange={(e) => setSearchTerm(e.target.value)}
                />
             </div>
         </div>

         <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
            <div className="overflow-x-auto">
               <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200">
                     <tr>
                        <th className="px-6 py-4 font-semibold text-slate-700">เลขประจำตัว</th>
                        <th className="px-6 py-4 font-semibold text-slate-700">ชื่อ-นามสกุล</th>
                        <th className="px-6 py-4 font-semibold text-slate-700">ประเภท</th>
                        <th className="px-6 py-4 font-semibold text-slate-700">กลุ่ม/ชั้น</th>
                        <th className="px-6 py-4 font-semibold text-slate-700 text-right">เงินหุ้น</th>
                        <th className="px-6 py-4 font-semibold text-slate-700 text-right">เงินออมทรัพย์</th>
                        <th className="px-6 py-4 font-semibold text-slate-700 text-right">หนี้สิน</th>
                        <th className="px-6 py-4 font-semibold text-slate-700 text-center w-16">จัดการ</th>
                     </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                     {filteredMembers.map(member => (
                        <tr 
                            key={member.id} 
                            className="hover:bg-slate-50 transition-colors group"
                        >
                           <td className="px-6 py-4 font-mono text-slate-600 cursor-pointer" onClick={() => setViewMember(member)}>{member.displayId}</td>
                           <td className="px-6 py-4 font-medium text-slate-900 group-hover:text-blue-600 cursor-pointer" onClick={() => setViewMember(member)}>{member.fullName}</td>
                           <td className="px-6 py-4 cursor-pointer" onClick={() => setViewMember(member)}>
                              {member.role === 'STUDENT' && <Badge color="blue">นักเรียน</Badge>}
                              {member.role === 'TEACHER' && <Badge color="green">ครู</Badge>}
                              {member.role === 'OCCUPATION' && <Badge color="yellow">กลุ่มอาชีพ</Badge>}
                           </td>
                           <td className="px-6 py-4 text-slate-600 cursor-pointer" onClick={() => setViewMember(member)}>{member.group}</td>
                           <td className="px-6 py-4 text-right font-medium text-amber-600 cursor-pointer" onClick={() => setViewMember(member)}>{formatCurrency(member.shareBalance || 0)}</td>
                           <td className="px-6 py-4 text-right font-medium text-emerald-600 cursor-pointer" onClick={() => setViewMember(member)}>{formatCurrency(member.balance)}</td>
                           <td className="px-6 py-4 text-right font-medium text-rose-600 cursor-pointer" onClick={() => setViewMember(member)}>
                             {member.loanBalance > 0 ? formatCurrency(member.loanBalance) : '-'}
                           </td>
                           <td className="px-6 py-4 text-center">
                              <button 
                                onClick={(e) => {
                                   e.stopPropagation();
                                   deleteMember(member.id);
                                }}
                                className="p-2 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-full transition-colors"
                                title="ลบสมาชิก"
                              >
                                  <Trash2 className="w-4 h-4" />
                              </button>
                           </td>
                        </tr>
                     ))}
                     {filteredMembers.length === 0 && (
                        <tr>
                           <td colSpan={8} className="px-6 py-8 text-center text-slate-400">ไม่พบข้อมูลสมาชิก</td>
                        </tr>
                     )}
                  </tbody>
               </table>
            </div>
         </div>

         {/* Add Modal */}
         {showAddModal && (
            <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 z-50">
               <Card className="w-full max-w-md p-6 relative animate-fade-in">
                  <button onClick={() => setShowAddModal(false)} className="absolute top-4 right-4 text-slate-400 hover:text-slate-600"><X className="w-5 h-5"/></button>
                  <h3 className="text-xl font-bold mb-4">เพิ่มสมาชิกใหม่</h3>
                  <form onSubmit={handleSubmit} className="space-y-4">
                     {/* Role Selector */}
                     <div>
                        <label className="block text-sm font-medium text-slate-700 mb-2">ประเภทสมาชิก</label>
                        <div className="grid grid-cols-3 gap-2">
                            <button
                               type="button"
                               onClick={() => handleRoleChange('STUDENT')}
                               className={`py-2 text-sm border rounded-lg ${formData.role === 'STUDENT' ? 'bg-blue-50 border-blue-500 text-blue-700 font-medium' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
                            >นักเรียน</button>
                            <button
                               type="button"
                               onClick={() => handleRoleChange('TEACHER')}
                               className={`py-2 text-sm border rounded-lg ${formData.role === 'TEACHER' ? 'bg-purple-50 border-purple-500 text-purple-700 font-medium' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
                            >ครู</button>
                            <button
                               type="button"
                               onClick={() => handleRoleChange('OCCUPATION')}
                               className={`py-2 text-sm border rounded-lg ${formData.role === 'OCCUPATION' ? 'bg-amber-50 border-amber-500 text-amber-700 font-medium' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}
                            >กลุ่มอาชีพ</button>
                        </div>
                     </div>

                     <Input 
                        label="เลขประจำตัว / รหัสกลุ่ม" 
                        value={formData.displayId} 
                        onChange={e => setFormData({...formData, displayId: e.target.value})} 
                        required 
                        placeholder={formData.role === 'STUDENT' ? 'เช่น 65001' : formData.role === 'TEACHER' ? 'เช่น T001' : 'เช่น G01'}
                     />
                     <Input 
                        label="ชื่อ-นามสกุล / ชื่อกลุ่ม" 
                        value={formData.fullName} 
                        onChange={e => setFormData({...formData, fullName: e.target.value})} 
                        required 
                     />
                     
                     {formData.role === 'STUDENT' ? (
                        <Select 
                           label="ระดับชั้น"
                           options={ALL_GRADES.map(g => ({ label: g, value: g }))}
                           value={formData.group}
                           onChange={e => setFormData({...formData, group: e.target.value})}
                        />
                     ) : (
                        <Input 
                           label={formData.role === 'TEACHER' ? 'แผนก/ตำแหน่ง' : 'หมวดหมู่/สังกัด'}
                           value={formData.group}
                           onChange={e => setFormData({...formData, group: e.target.value})}
                        />
                     )}

                     <div className="flex justify-end gap-2 pt-2">
                        <Button type="button" variant="secondary" onClick={() => setShowAddModal(false)}>ยกเลิก</Button>
                        <Button type="submit">บันทึก</Button>
                     </div>
                  </form>
               </Card>
            </div>
         )}
      </div>
    );
  };

  const BankSystemView = () => {
     const [searchTerm, setSearchTerm] = useState('');
     
     // Operation States
     const [bankTab, setBankTab] = useState<'GENERAL' | 'SHARE' | 'FIXED' | 'CSR'>('GENERAL');
     const [amount, setAmount] = useState<string>('');
     
     // Fixed Deposit
     const [fdDuration, setFdDuration] = useState(12);
     const [fdRate, setFdRate] = useState(state.settings.fixedDepositRates[12] || 2.25);
     
     // CSR
     const [csrName, setCsrName] = useState(''); // Donor or Withdrawer Name

     // Debt Management States
     const [showLoanModal, setShowLoanModal] = useState(false);
     const [loanPaymentMode, setLoanPaymentMode] = useState<'FULL' | 'PARTIAL'>('FULL');
     const [calculatedInterest, setCalculatedInterest] = useState(0);

     // AI
     const [aiAdvice, setAiAdvice] = useState<string | null>(null);
     const [loadingAi, setLoadingAi] = useState(false);
     
     const foundMembers = useMemo(() => {
        if (!searchTerm) return [];
        return state.members.filter(m => 
           m.displayId === searchTerm || m.fullName.toLowerCase().includes(searchTerm.toLowerCase())
        ).slice(0, 5);
     }, [searchTerm, state.members]);

     const selectedMemberTransactions = useMemo(() => {
        if (!bankSelectedMember) return [];
        return state.transactions
            .filter(t => t.memberId === bankSelectedMember.id)
            .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
     }, [bankSelectedMember, state.transactions]);

     // Update fdRate when duration changes
     useEffect(() => {
        setFdRate(state.settings.fixedDepositRates[fdDuration] || 2.0);
     }, [fdDuration, state.settings.fixedDepositRates]);

     const refreshMember = (id: string) => {
        const m = state.members.find(m => m.id === id);
        if (m) setBankSelectedMember(m);
     };

     const handleGeneralOperation = (type: TransactionType) => {
        if (!bankSelectedMember || !amount) return;
        const val = parseFloat(amount);
        if (isNaN(val) || val <= 0) {
           alert("กรุณาระบุจำนวนเงินที่ถูกต้อง");
           return;
        }
        processTransaction(bankSelectedMember.id, type, val);
        setAmount('');
        refreshMember(bankSelectedMember.id);
     };

     const handleCsrOperation = (type: 'CSR_DONATE' | 'CSR_WITHDRAW') => {
        if (!bankSelectedMember || !amount) return;
        const val = parseFloat(amount);
        if (isNaN(val) || val <= 0) {
           alert("กรุณาระบุจำนวนเงินที่ถูกต้อง");
           return;
        }
        if (!csrName.trim()) {
            alert(type === 'CSR_DONATE' ? "กรุณาระบุชื่อผู้บริจาค" : "กรุณาระบุชื่อผู้รับเงิน/ผู้ถอน");
            return;
        }

        const note = type === 'CSR_DONATE' ? `รับเงินบริจาคจาก: ${csrName}` : `ถอนเงินบริจาคโดย: ${csrName}`;
        processTransaction(bankSelectedMember.id, type, val, note);
        setAmount('');
        setCsrName('');
        refreshMember(bankSelectedMember.id);
     };

     const handleLoanPaymentSubmit = () => {
         if (!bankSelectedMember || !amount) return;
         const val = parseFloat(amount);
         if (isNaN(val) || val <= 0) return;
         
         const note = loanPaymentMode === 'FULL' 
            ? `ชำระหนี้เต็มจำนวน (รวมดอกเบี้ย ${formatCurrency(calculatedInterest)})` 
            : `ชำระหนี้บางส่วน`;

         processTransaction(bankSelectedMember.id, 'LOAN_PAYMENT', val, note);
         setAmount('');
         setShowLoanModal(false);
         refreshMember(bankSelectedMember.id);
     };

     const handleOpenCalculateDebt = () => {
         if(!bankSelectedMember) return;
         
         // Calculate simple interest estimate
         const lastLoan = [...state.transactions]
            .filter(t => t.memberId === bankSelectedMember.id && t.type === 'LOAN')
            .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())[0];
            
         let interest = 0;
         if (lastLoan) {
             const daysDiff = (new Date().getTime() - new Date(lastLoan.timestamp).getTime()) / (1000 * 3600 * 24);
             interest = bankSelectedMember.loanBalance * (state.settings.loanInterestRate / 100) * (daysDiff / 365);
         }
         
         setCalculatedInterest(interest);
         setLoanPaymentMode('FULL');
         setAmount((bankSelectedMember.loanBalance).toString()); 
         setShowLoanModal(true);
     };

     const handleOpenFixedDeposit = () => {
       if (!bankSelectedMember || !amount) return;
       const val = parseFloat(amount);
       if (isNaN(val) || val < 1) { // Min 1
          alert("เงินฝากประจำขั้นต่ำ 1 บาท");
          return;
       }
       openFixedDeposit(bankSelectedMember.id, val, fdDuration, fdRate);
       setAmount('');
       refreshMember(bankSelectedMember.id);
     };

     const handleCloseFixedDeposit = (depositId: string) => {
       if(!bankSelectedMember) return;
       if(confirm("ยืนยันการปิดบัญชีฝากประจำนี้? ยอดเงินจะถูกโอนเข้าบัญชีออมทรัพย์")) {
         closeFixedDeposit(bankSelectedMember.id, depositId);
         refreshMember(bankSelectedMember.id);
       }
     };

     const handleAskAI = async () => {
       if (!bankSelectedMember) return;
       setLoadingAi(true);
       setAiAdvice(null);
       const advice = await analyzeStudentFinances(bankSelectedMember, state.transactions, state.settings);
       setAiAdvice(advice);
       setLoadingAi(false);
     };

     return (
        <>
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 h-full">
               {/* Left: Selector */}
               <div className="lg:col-span-1 space-y-4">
                  <Card className="p-6">
                     <h3 className="font-bold text-lg mb-4">ค้นหาบัญชี</h3>
                     <div className="relative mb-4">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-5 h-5" />
                        <input 
                           type="text" 
                           placeholder="พิมพ์ชื่อ หรือรหัส..." 
                           className="w-full pl-10 pr-4 py-3 rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-blue-500"
                           value={searchTerm}
                           onChange={(e) => setSearchTerm(e.target.value)}
                        />
                     </div>
                     <div className="space-y-2">
                        {foundMembers.map(m => (
                           <button 
                              key={m.id}
                              onClick={() => {
                                 setBankSelectedMember(m);
                                 setSearchTerm('');
                                 setAiAdvice(null);
                                 setAmount('');
                                 setCsrName('');
                              }}
                              className="w-full text-left p-3 rounded-lg hover:bg-slate-50 border border-transparent hover:border-slate-200 transition-all flex justify-between items-center group"
                           >
                              <div>
                                 <div className="font-medium group-hover:text-blue-700 flex items-center gap-1">
                                    {m.role === 'STUDENT' && <GraduationCap className="w-3 h-3 text-slate-400"/>}
                                    {m.role === 'TEACHER' && <User className="w-3 h-3 text-slate-400"/>}
                                    {m.role === 'OCCUPATION' && <Briefcase className="w-3 h-3 text-slate-400"/>}
                                    {m.fullName}
                                 </div>
                                 <div className="text-xs text-slate-500">{m.displayId} • {m.group}</div>
                              </div>
                              <ArrowUpRight className="w-4 h-4 text-slate-300 group-hover:text-blue-500" />
                           </button>
                        ))}
                        {searchTerm && foundMembers.length === 0 && (
                           <div className="text-center text-slate-400 text-sm py-4">ไม่พบข้อมูล</div>
                        )}
                     </div>
                  </Card>

                  {/* Instructions */}
                  <div className="bg-blue-50 p-4 rounded-xl text-sm text-blue-800 border border-blue-100">
                     <h4 className="font-bold mb-2">คำแนะนำ</h4>
                     <ul className="list-disc list-inside space-y-1 opacity-80">
                        <li>ใช้เมนู "หุ้น" เพื่อซื้อขายหุ้นโรงเรียน</li>
                        <li>หากมีหนี้ค้างชำระ กดปุ่ม "คำนวณยอดหนี้" เพื่อชำระคืน</li>
                        <li>CSR ใช้สำหรับบันทึกเงินบริจาค</li>
                     </ul>
                  </div>
               </div>

               {/* Right: Operations */}
               <div className="lg:col-span-2">
                  {bankSelectedMember ? (
                     <div className="space-y-6">
                        {/* Member Header */}
                        <Card className="p-6 bg-gradient-to-r from-slate-800 to-slate-900 text-white border-none relative overflow-hidden">
                           <div className="absolute top-0 right-0 p-4 opacity-10">
                              <Landmark className="w-32 h-32" />
                           </div>
                           <div className="relative z-10 flex justify-between items-start">
                              <div>
                                 <div className="text-slate-400 text-sm mb-1 flex items-center gap-2">
                                    บัญชี: 
                                    {bankSelectedMember.role === 'STUDENT' ? 'นักเรียน' : bankSelectedMember.role === 'TEACHER' ? 'ครู/บุคลากร' : 'กลุ่มอาชีพ'}
                                 </div>
                                 <h2 className="text-2xl font-bold">{bankSelectedMember.fullName}</h2>
                                 <div className="flex items-center gap-3 mt-2 text-slate-300 text-sm">
                                    <span>ID: {bankSelectedMember.displayId}</span>
                                    <span className="w-1 h-1 bg-slate-500 rounded-full"></span>
                                    <span>{bankSelectedMember.group}</span>
                                 </div>
                              </div>
                              <div className="text-right">
                                 <div className="text-slate-400 text-xs uppercase tracking-wider mb-1">ยอดเงินออมทรัพย์</div>
                                 <div className="text-3xl font-bold text-emerald-400">{formatCurrency(bankSelectedMember.balance)}</div>
                                 
                                 <div className="flex justify-end gap-3 mt-1">
                                     <div className="text-amber-400 font-medium text-sm flex items-center gap-1">
                                        <div className="w-2 h-2 rounded-full bg-amber-500"></div>
                                        หุ้น: {formatCurrency(bankSelectedMember.shareBalance || 0)}
                                     </div>
                                     {bankSelectedMember.loanBalance > 0 && (
                                        <div className="text-rose-400 font-medium text-sm flex items-center gap-1">
                                           <div className="w-2 h-2 rounded-full bg-rose-500"></div>
                                           หนี้สิน: {formatCurrency(bankSelectedMember.loanBalance)}
                                        </div>
                                     )}
                                     {(bankSelectedMember.csrBalance || 0) > 0 && (
                                        <div className="text-pink-400 font-medium text-sm flex items-center gap-1">
                                           <div className="w-2 h-2 rounded-full bg-pink-500"></div>
                                           CSR: {formatCurrency(bankSelectedMember.csrBalance || 0)}
                                        </div>
                                     )}
                                 </div>
                              </div>
                           </div>
                        </Card>

                        {/* Tabs */}
                        <div className="flex border-b border-slate-200 bg-white rounded-t-lg">
                           <button
                              onClick={() => setBankTab('GENERAL')}
                              className={`flex-1 py-3 text-sm font-medium border-b-2 transition-colors flex items-center justify-center gap-2 ${
                                 bankTab === 'GENERAL' ? 'border-blue-600 text-blue-600' : 'border-transparent text-slate-500 hover:text-slate-700'
                              }`}
                           >
                              <Wallet className="w-4 h-4" /> ออมทรัพย์/กู้
                           </button>
                           <button
                              onClick={() => setBankTab('SHARE')}
                              className={`flex-1 py-3 text-sm font-medium border-b-2 transition-colors flex items-center justify-center gap-2 ${
                                 bankTab === 'SHARE' ? 'border-amber-600 text-amber-600' : 'border-transparent text-slate-500 hover:text-slate-700'
                              }`}
                           >
                              <Coins className="w-4 h-4" /> หุ้นโรงเรียน
                           </button>
                           <button
                              onClick={() => setBankTab('FIXED')}
                              className={`flex-1 py-3 text-sm font-medium border-b-2 transition-colors flex items-center justify-center gap-2 ${
                                 bankTab === 'FIXED' ? 'border-indigo-600 text-indigo-600' : 'border-transparent text-slate-500 hover:text-slate-700'
                              }`}
                           >
                              <PiggyBank className="w-4 h-4" /> ฝากประจำ
                           </button>
                           <button
                              onClick={() => setBankTab('CSR')}
                              className={`flex-1 py-3 text-sm font-medium border-b-2 transition-colors flex items-center justify-center gap-2 ${
                                 bankTab === 'CSR' ? 'border-pink-600 text-pink-600' : 'border-transparent text-slate-500 hover:text-slate-700'
                              }`}
                           >
                              <Heart className="w-4 h-4" /> CSR
                           </button>
                        </div>

                        {/* Operation Area */}
                        <Card className="p-6 rounded-t-none border-t-0">
                           {bankTab === 'GENERAL' && (
                              <>
                                 <div className="flex justify-between items-center mb-4">
                                    <h3 className="font-bold text-lg flex items-center gap-2">
                                        <Wallet className="w-5 h-5 text-slate-500" /> ทำรายการทั่วไป
                                    </h3>
                                 </div>

                                 {/* Special Section: Debt Management */}
                                 {bankSelectedMember.loanBalance > 0 && (
                                    <div className="mb-6 bg-rose-50 border border-rose-100 rounded-xl p-4 flex flex-col sm:flex-row justify-between items-center gap-4 animate-fade-in">
                                        <div className="flex items-center gap-3">
                                            <div className="bg-rose-100 p-2 rounded-full text-rose-600">
                                                <AlertCircle className="w-6 h-6" />
                                            </div>
                                            <div>
                                                <div className="text-rose-800 font-bold">มียอดหนี้คงค้าง</div>
                                                <div className="text-rose-600 text-sm">จำนวน {formatCurrency(bankSelectedMember.loanBalance)}</div>
                                            </div>
                                        </div>
                                        <Button 
                                            variant="danger" 
                                            className="w-full sm:w-auto shadow-md"
                                            onClick={handleOpenCalculateDebt}
                                        >
                                            <Calculator className="w-4 h-4" /> คำนวณยอดหนี้คงเหลือ
                                        </Button>
                                    </div>
                                 )}

                                 <div className="mb-6">
                                    <label className="block text-sm font-medium text-slate-700 mb-2">จำนวนเงิน</label>
                                    <div className="relative">
                                       <span className="absolute left-4 top-1/2 -translate-y-1/2 font-bold text-slate-400">฿</span>
                                       <input 
                                          type="number" 
                                          className="w-full pl-10 pr-4 py-4 text-xl font-bold rounded-xl border border-slate-200 focus:ring-2 focus:ring-blue-500 focus:outline-none"
                                          placeholder="0.00"
                                          value={amount}
                                          onChange={(e) => setAmount(e.target.value)}
                                          min="0"
                                       />
                                    </div>
                                 </div>
                                 
                                 <div className="grid grid-cols-2 gap-3">
                                    <Button variant="success" className="h-12 text-lg" onClick={() => handleGeneralOperation('DEPOSIT')}>
                                       <ArrowDownLeft className="w-5 h-5" /> ฝากออมทรัพย์
                                    </Button>
                                    <Button variant="danger" className="h-12 text-lg" onClick={() => handleGeneralOperation('WITHDRAW')}>
                                       <ArrowUpRight className="w-5 h-5" /> ถอนเงิน
                                    </Button>
                                    <Button variant="secondary" className="h-12 text-orange-600 border border-orange-200 hover:bg-orange-50 col-span-2" onClick={() => handleGeneralOperation('LOAN')}>
                                       ขอสินเชื่อ / กู้ยืมเพิ่ม
                                    </Button>
                                 </div>
                              </>
                           )}

                           {bankTab === 'SHARE' && (
                               <>
                                   <div className="flex justify-between items-center mb-4">
                                       <h3 className="font-bold text-lg flex items-center gap-2 text-amber-700">
                                           <Coins className="w-5 h-5" /> หุ้นโรงเรียน / เงินลงทุน
                                       </h3>
                                       <Badge color="yellow">ปันผล {state.settings.shareDividendRate}% ต่อปี</Badge>
                                   </div>

                                   <div className="bg-amber-50 p-4 rounded-xl border border-amber-100 mb-6 flex items-center justify-between">
                                        <div>
                                            <div className="text-sm text-amber-800">มูลค่าหุ้นปัจจุบัน</div>
                                            <div className="text-2xl font-bold text-amber-700">{formatCurrency(bankSelectedMember.shareBalance || 0)}</div>
                                        </div>
                                        <TrendingUp className="w-8 h-8 text-amber-300" />
                                   </div>

                                   <div className="mb-6">
                                       <label className="block text-sm font-medium text-slate-700 mb-2">จำนวนเงินลงทุน</label>
                                       <div className="relative">
                                          <span className="absolute left-4 top-1/2 -translate-y-1/2 font-bold text-slate-400">฿</span>
                                          <input 
                                             type="number" 
                                             className="w-full pl-10 pr-4 py-4 text-xl font-bold rounded-xl border border-slate-200 focus:ring-2 focus:ring-amber-500 focus:outline-none"
                                             placeholder="0.00"
                                             value={amount}
                                             onChange={(e) => setAmount(e.target.value)}
                                             min="0"
                                          />
                                       </div>
                                   </div>

                                   <div className="grid grid-cols-2 gap-3">
                                       <Button className="h-12 bg-amber-500 hover:bg-amber-600 text-white" onClick={() => handleGeneralOperation('SHARE_BUY')}>
                                          <ArrowDownLeft className="w-5 h-5" /> ซื้อหุ้นเพิ่ม
                                       </Button>
                                       <Button className="h-12 bg-slate-500 hover:bg-slate-600 text-white" onClick={() => handleGeneralOperation('SHARE_SELL')}>
                                          <ArrowUpRight className="w-5 h-5" /> ขายคืนหุ้น
                                       </Button>
                                   </div>
                               </>
                           )}

                           {bankTab === 'FIXED' && (
                              <>
                                 <div className="flex justify-between items-center mb-4">
                                    <h3 className="font-bold text-lg flex items-center gap-2">
                                       <PiggyBank className="w-5 h-5 text-indigo-500" /> บัญชีฝากประจำ
                                    </h3>
                                 </div>

                                 {/* Open New Fixed Deposit */}
                                 <div className="bg-indigo-50 p-4 rounded-xl border border-indigo-100 mb-6">
                                    <h4 className="font-bold text-indigo-900 mb-3">เปิดบัญชีใหม่</h4>
                                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-4">
                                       <div>
                                          <label className="block text-xs font-medium text-indigo-800 mb-1">จำนวนเงินฝาก</label>
                                          <input 
                                             type="number" 
                                             className="w-full px-3 py-2 rounded-lg border border-indigo-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                             placeholder="ขั้นต่ำ 1 บาท"
                                             value={amount}
                                             onChange={(e) => setAmount(e.target.value)}
                                          />
                                       </div>
                                       <div>
                                          <label className="block text-xs font-medium text-indigo-800 mb-1">ระยะเวลา (เดือน)</label>
                                          <select 
                                            className="w-full px-3 py-2 rounded-lg border border-indigo-200 bg-white"
                                            value={fdDuration}
                                            onChange={(e) => setFdDuration(Number(e.target.value))}
                                          >
                                             <option value={3}>3 เดือน</option>
                                             <option value={6}>6 เดือน</option>
                                             <option value={12}>12 เดือน</option>
                                             <option value={24}>24 เดือน</option>
                                             <option value={36}>36 เดือน</option>
                                          </select>
                                       </div>
                                       <div>
                                          <label className="block text-xs font-medium text-indigo-800 mb-1">ดอกเบี้ย (%)</label>
                                          <input 
                                             type="number" 
                                             className="w-full px-3 py-2 rounded-lg border border-indigo-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                                             value={fdRate}
                                             onChange={(e) => setFdRate(parseFloat(e.target.value))}
                                             step="0.05"
                                          />
                                       </div>
                                    </div>
                                    <Button 
                                      variant="primary" 
                                      className="w-full bg-indigo-600 hover:bg-indigo-700"
                                      onClick={handleOpenFixedDeposit}
                                    >
                                       ยืนยันการฝากประจำ
                                    </Button>
                                 </div>

                                 {/* List Active Deposits */}
                                 <h4 className="font-bold text-slate-700 mb-2 text-sm">บัญชีที่ใช้งานอยู่</h4>
                                 <div className="space-y-3">
                                    {bankSelectedMember.fixedDeposits.filter(d => d.status === 'ACTIVE').map(deposit => (
                                       <div key={deposit.id} className="bg-white border border-slate-200 rounded-lg p-3 flex justify-between items-center shadow-sm">
                                          <div>
                                             <div className="font-bold text-indigo-700">{formatCurrency(deposit.amount)}</div>
                                             <div className="text-xs text-slate-500 flex items-center gap-2 mt-1">
                                                <Calendar className="w-3 h-3" /> ครบกำหนด: {formatDate(deposit.maturityDate)}
                                                <span className="bg-slate-100 px-1.5 rounded text-slate-600">{deposit.durationMonths} เดือน</span>
                                                <span className="bg-green-100 text-green-700 px-1.5 rounded">{deposit.interestRate}%</span>
                                             </div>
                                          </div>
                                          <Button variant="secondary" className="text-xs py-1 px-3 h-auto" onClick={() => handleCloseFixedDeposit(deposit.id)}>
                                             ถอน/ปิดบัญชี
                                          </Button>
                                       </div>
                                    ))}
                                    {bankSelectedMember.fixedDeposits.filter(d => d.status === 'ACTIVE').length === 0 && (
                                       <div className="text-center text-slate-400 py-4 border-2 border-dashed border-slate-100 rounded-lg">
                                          ไม่มีบัญชีฝากประจำ
                                       </div>
                                    )}
                                 </div>
                              </>
                           )}

                           {bankTab === 'CSR' && (
                              <>
                                 <div className="flex justify-between items-center mb-4">
                                    <h3 className="font-bold text-lg flex items-center gap-2 text-pink-700">
                                       <Heart className="w-5 h-5" /> เงินกองทุน CSR / บริจาค (ส่วนตัว)
                                    </h3>
                                    <div className="bg-pink-100 px-3 py-1 rounded-full text-pink-800 text-sm font-bold">
                                       สะสม: {formatCurrency(bankSelectedMember.csrBalance || 0)}
                                    </div>
                                 </div>
                                 <div className="bg-pink-50 p-3 rounded-lg text-xs text-pink-800 mb-4 border border-pink-100">
                                     การทำรายการในหน้านี้ จะบันทึกยอดเงินบริจาคในนามสมาชิกท่านนี้
                                 </div>

                                 <div className="space-y-4">
                                     <div>
                                        <label className="block text-sm font-medium text-slate-700 mb-2">จำนวนเงิน</label>
                                        <div className="relative">
                                           <span className="absolute left-4 top-1/2 -translate-y-1/2 font-bold text-slate-400">฿</span>
                                           <input 
                                              type="number" 
                                              className="w-full pl-10 pr-4 py-3 text-lg font-bold rounded-xl border border-slate-200 focus:ring-2 focus:ring-pink-500 focus:outline-none"
                                              placeholder="0.00"
                                              value={amount}
                                              onChange={(e) => setAmount(e.target.value)}
                                              min="0"
                                           />
                                        </div>
                                     </div>

                                     <div>
                                        <label className="block text-sm font-medium text-slate-700 mb-2">
                                            {amount && parseFloat(amount) > 0 
                                                ? 'ชื่อผู้บริจาค / ชื่อผู้รับเงิน' 
                                                : 'ชื่อผู้บริจาค หรือ ผู้เบิกจ่าย'}
                                        </label>
                                        <input 
                                           type="text" 
                                           className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-pink-500 focus:outline-none"
                                           placeholder="ระบุชื่อ... (ถ้าว่างจะใช้ชื่อสมาชิก)"
                                           value={csrName}
                                           onChange={(e) => setCsrName(e.target.value)}
                                        />
                                     </div>

                                     <div className="grid grid-cols-2 gap-4 pt-2">
                                        <Button 
                                            className="h-12 bg-emerald-500 hover:bg-emerald-600 text-white" 
                                            onClick={() => handleCsrOperation('CSR_DONATE')}
                                        >
                                            <ArrowDownLeft className="w-5 h-5" /> รับเงินบริจาค
                                        </Button>
                                        <Button 
                                            className="h-12 bg-rose-500 hover:bg-rose-600 text-white" 
                                            onClick={() => handleCsrOperation('CSR_WITHDRAW')}
                                        >
                                            <ArrowUpRight className="w-5 h-5" /> ถอนเงินบริจาค
                                        </Button>
                                     </div>
                                 </div>
                              </>
                           )}
                        </Card>

                        {/* Recent Transactions for Selected Member */}
                        <Card className="p-0 overflow-hidden">
                           <div className="bg-slate-50 px-6 py-3 border-b border-slate-200 flex items-center gap-2">
                               <History className="w-4 h-4 text-slate-500"/>
                               <h4 className="font-bold text-slate-700 text-sm">ประวัติการทำรายการล่าสุด (สมาชิกนี้)</h4>
                           </div>
                           <div className="divide-y divide-slate-100 max-h-48 overflow-y-auto">
                               {selectedMemberTransactions.slice(0, 10).map(t => {
                                   const isPositive = ['DEPOSIT', 'LOAN', 'FIXED_DEPOSIT_OPEN', 'CSR_DONATE', 'SHARE_BUY'].includes(t.type);
                                   return (
                                   <div key={t.id} className="px-6 py-3 flex justify-between items-center hover:bg-slate-50 text-sm">
                                       <div>
                                           <div className="font-medium text-slate-800">
                                                {t.type === 'DEPOSIT' && 'ฝากออมทรัพย์'}
                                                {t.type === 'WITHDRAW' && 'ถอนเงิน'}
                                                {t.type === 'LOAN' && 'กู้ยืมเงิน'}
                                                {t.type === 'LOAN_PAYMENT' && 'ชำระหนี้'}
                                                {t.type === 'SHARE_BUY' && 'ซื้อหุ้น'}
                                                {t.type === 'SHARE_SELL' && 'ขายหุ้น'}
                                                {t.type === 'FIXED_DEPOSIT_OPEN' && 'เปิดฝากประจำ'}
                                                {t.type === 'FIXED_DEPOSIT_CLOSE' && 'ถอนฝากประจำ'}
                                                {t.type === 'CSR_DONATE' && 'รับเงินบริจาค'}
                                                {t.type === 'CSR_WITHDRAW' && 'ถอนเงินบริจาค'}
                                           </div>
                                           <div className="text-xs text-slate-500">{formatDate(t.timestamp)}</div>
                                           {t.note && <div className="text-xs text-slate-400 mt-1 italic">{t.note}</div>}
                                       </div>
                                       <div className={`font-bold ${isPositive ? 'text-emerald-600' : 'text-rose-600'}`}>
                                           {isPositive ? '+' : '-'}{formatCurrency(t.amount)}
                                       </div>
                                   </div>
                               )})}
                               {selectedMemberTransactions.length === 0 && (
                                   <div className="px-6 py-8 text-center text-slate-400 text-sm">ยังไม่มีรายการ</div>
                               )}
                           </div>
                        </Card>
                        
                        {/* Gemini AI Advisor Section */}
                        <Card className="p-6 border border-purple-100 bg-gradient-to-br from-white to-purple-50">
                            <div className="flex justify-between items-center mb-4">
                               <h3 className="font-bold text-lg flex items-center gap-2 text-purple-900">
                                  <Sparkles className="w-5 h-5 text-purple-600" /> AI ผู้ช่วยอัจฉริยะ
                               </h3>
                               <Button 
                                  variant="secondary" 
                                  onClick={handleAskAI} 
                                  disabled={loadingAi}
                                  className="text-sm py-1 px-3"
                               >
                                  {loadingAi ? 'กำลังวิเคราะห์...' : 'วิเคราะห์สุขภาพการเงิน'}
                               </Button>
                            </div>
                            {aiAdvice ? (
                               <div className="bg-white p-4 rounded-lg border border-purple-100 shadow-sm text-slate-700 leading-relaxed animate-fade-in">
                                  {aiAdvice}
                               </div>
                            ) : (
                               <div className="text-sm text-slate-500 text-center py-4">
                                  คลิกปุ่มเพื่อขอคำแนะนำด้านการเงินสำหรับสมาชิกรายนี้จาก AI
                               </div>
                            )}
                        </Card>
                     </div>
                  ) : (
                     <div className="h-full flex flex-col items-center justify-center text-slate-400 space-y-4 opacity-50 py-20">
                        <Landmark className="w-16 h-16" />
                        <p>กรุณาเลือกบัญชีสมาชิกทางด้านซ้ายเพื่อทำรายการ</p>
                     </div>
                  )}
               </div>
            </div>

            {/* Loan Payment Modal */}
            {showLoanModal && bankSelectedMember && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
                    <Card className="w-full max-w-md p-6 relative animate-fade-in bg-white">
                        <button onClick={() => setShowLoanModal(false)} className="absolute top-4 right-4 text-slate-400 hover:text-slate-600"><X className="w-5 h-5"/></button>
                        
                        <div className="text-center mb-6">
                            <div className="bg-rose-100 w-12 h-12 rounded-full flex items-center justify-center mx-auto mb-3 text-rose-600">
                                <Calculator className="w-6 h-6" />
                            </div>
                            <h3 className="text-xl font-bold text-slate-800">คำนวณและชำระหนี้</h3>
                            <p className="text-slate-500 text-sm">{bankSelectedMember.fullName}</p>
                        </div>

                        <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 mb-6 space-y-3">
                            <div className="flex justify-between text-sm">
                                <span className="text-slate-500">เงินต้นคงค้าง (ยอดหนี้)</span>
                                <span className="font-bold text-slate-800">{formatCurrency(bankSelectedMember.loanBalance)}</span>
                            </div>
                            <div className="flex justify-between text-sm">
                                <span className="text-slate-500">ดอกเบี้ยสะสม (โดยประมาณ)</span>
                                <span className="font-bold text-rose-600">+{formatCurrency(calculatedInterest)}</span>
                            </div>
                            <div className="border-t border-slate-200 pt-2 flex justify-between font-bold text-lg">
                                <span>ยอดรวมที่ต้องชำระ</span>
                                <span className="text-rose-700">{formatCurrency(bankSelectedMember.loanBalance + calculatedInterest)}</span>
                            </div>
                        </div>

                        <div className="space-y-4">
                            <div className="grid grid-cols-2 gap-3">
                                <button
                                    onClick={() => {
                                        setLoanPaymentMode('FULL');
                                        setAmount(bankSelectedMember.loanBalance.toString());
                                    }}
                                    className={`p-3 rounded-lg border-2 text-sm font-medium transition-all flex flex-col items-center gap-1 ${
                                        loanPaymentMode === 'FULL' ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-slate-100 text-slate-500 hover:border-slate-200'
                                    }`}
                                >
                                    <CheckCircle2 className={`w-5 h-5 ${loanPaymentMode === 'FULL' ? 'text-blue-500' : 'text-slate-300'}`} />
                                    ชำระเต็มจำนวน
                                </button>
                                <button
                                    onClick={() => {
                                        setLoanPaymentMode('PARTIAL');
                                        setAmount('');
                                    }}
                                    className={`p-3 rounded-lg border-2 text-sm font-medium transition-all flex flex-col items-center gap-1 ${
                                        loanPaymentMode === 'PARTIAL' ? 'border-blue-500 bg-blue-50 text-blue-700' : 'border-slate-100 text-slate-500 hover:border-slate-200'
                                    }`}
                                >
                                    <PieChart className={`w-5 h-5 ${loanPaymentMode === 'PARTIAL' ? 'text-blue-500' : 'text-slate-300'}`} />
                                    ชำระบางส่วน
                                </button>
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-slate-700 mb-2">
                                    {loanPaymentMode === 'FULL' ? 'ยอดที่ต้องชำระ' : 'ระบุจำนวนเงิน'}
                                </label>
                                <div className="relative">
                                    <span className="absolute left-4 top-1/2 -translate-y-1/2 font-bold text-slate-400">฿</span>
                                    <input 
                                        type="number" 
                                        className={`w-full pl-10 pr-4 py-3 text-lg font-bold rounded-xl border focus:outline-none ${
                                            loanPaymentMode === 'FULL' 
                                                ? 'bg-slate-100 border-slate-200 text-slate-500 cursor-not-allowed' 
                                                : 'border-slate-300 focus:ring-2 focus:ring-blue-500 text-slate-800'
                                        }`}
                                        value={amount}
                                        onChange={(e) => setAmount(e.target.value)}
                                        readOnly={loanPaymentMode === 'FULL'}
                                    />
                                </div>
                            </div>

                            <Button 
                                className="w-full h-12 text-lg" 
                                variant="primary"
                                onClick={handleLoanPaymentSubmit}
                            >
                                ยืนยันการชำระหนี้
                            </Button>
                        </div>
                    </Card>
                </div>
            )}
        </>
     );
  };

  const SettingsView = () => (
     <div className="max-w-2xl mx-auto space-y-6">
        <h2 className="text-2xl font-bold text-slate-800">ตั้งค่าระบบ</h2>
        <Card className="p-6">
           <h3 className="font-bold text-lg mb-6 pb-2 border-b">อัตราดอกเบี้ย (ต่อปี)</h3>
           <div className="space-y-6">
              <div className="flex items-center gap-4">
                 <div className="flex-1">
                    <label className="font-medium text-slate-700">ดอกเบี้ยเงินฝากออมทรัพย์ (%)</label>
                 </div>
                 <div className="w-32">
                    <Input 
                       type="number" 
                       step="0.01" 
                       value={state.settings.depositInterestRate}
                       onChange={(e) => updateSettings('depositInterestRate', parseFloat(e.target.value))}
                    />
                 </div>
              </div>
              <div className="flex items-center gap-4">
                 <div className="flex-1">
                    <label className="font-medium text-slate-700">ดอกเบี้ยเงินกู้ (%)</label>
                 </div>
                 <div className="w-32">
                    <Input 
                       type="number" 
                       step="0.01" 
                       value={state.settings.loanInterestRate}
                       onChange={(e) => updateSettings('loanInterestRate', parseFloat(e.target.value))}
                    />
                 </div>
              </div>
               <div className="flex items-center gap-4">
                 <div className="flex-1">
                    <label className="font-medium text-slate-700">เงินปันผลหุ้น (Dividend Rate %)</label>
                 </div>
                 <div className="w-32">
                    <Input 
                       type="number" 
                       step="0.01" 
                       value={state.settings.shareDividendRate || 3.5}
                       onChange={(e) => updateSettings('shareDividendRate', parseFloat(e.target.value))}
                    />
                 </div>
              </div>
              
              <div className="pt-4 border-t border-slate-100">
                 <h4 className="font-medium text-slate-800 mb-4">ดอกเบี้ยฝากประจำมาตรฐาน</h4>
                 <div className="grid grid-cols-2 gap-4">
                     {[3, 6, 12, 24, 36].map(month => (
                        <div key={month} className="flex items-center justify-between bg-slate-50 p-3 rounded-lg">
                           <span className="text-sm text-slate-600">{month} เดือน</span>
                           <div className="flex items-center gap-2">
                              <input 
                                 type="number"
                                 step="0.01"
                                 className="w-16 text-right px-2 py-1 rounded border border-slate-300 text-sm"
                                 value={state.settings.fixedDepositRates[month] || 0}
                                 onChange={(e) => {
                                    const newRates = {...state.settings.fixedDepositRates, [month]: parseFloat(e.target.value)};
                                    updateSettings('fixedDepositRates', newRates);
                                 }}
                              />
                              <span className="text-xs text-slate-500">%</span>
                           </div>
                        </div>
                     ))}
                 </div>
              </div>
           </div>
        </Card>
     </div>
  );

  // --- Main Layout ---
  return (
    <div className="flex h-screen bg-slate-50 overflow-hidden">
      {/* Sidebar */}
      <aside className="w-64 bg-slate-900 text-slate-300 flex flex-col shadow-xl z-20 hidden md:flex">
        <div className="p-6 flex items-center gap-3 text-white">
           <div className="bg-blue-600 p-2 rounded-lg">
              <Landmark className="w-6 h-6" />
           </div>
           <span className="font-bold text-lg tracking-tight">School Bank</span>
        </div>
        
        <nav className="flex-1 px-4 py-6 space-y-2">
           <button 
              onClick={() => setActiveTab('dashboard')} 
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-all ${activeTab === 'dashboard' ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/50' : 'hover:bg-slate-800'}`}
           >
              <LayoutDashboard className="w-5 h-5" /> ภาพรวม
           </button>
           <button 
              onClick={() => setActiveTab('bank')} 
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-all ${activeTab === 'bank' ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/50' : 'hover:bg-slate-800'}`}
           >
              <Wallet className="w-5 h-5" /> ฝาก-ถอนเงิน
           </button>
           <button 
              onClick={() => setActiveTab('members')} 
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-all ${activeTab === 'members' ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/50' : 'hover:bg-slate-800'}`}
           >
              <Users className="w-5 h-5" /> รายชื่อสมาชิก
           </button>
           <button 
              onClick={() => setActiveTab('reports')} 
              className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-all ${activeTab === 'reports' ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/50' : 'hover:bg-slate-800'}`}
           >
              <ClipboardList className="w-5 h-5" /> รายงาน
           </button>
           <div className="pt-4 mt-4 border-t border-slate-800">
              <button 
                 onClick={() => setActiveTab('settings')} 
                 className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg transition-all ${activeTab === 'settings' ? 'bg-blue-600 text-white shadow-lg shadow-blue-900/50' : 'hover:bg-slate-800'}`}
              >
                 <SettingsIcon className="w-5 h-5" /> ตั้งค่าระบบ
              </button>
           </div>
        </nav>

        <div className="p-4 bg-slate-950 text-xs text-center text-slate-600">
           v1.5.0 Share & Global CSR
        </div>
      </aside>

      {/* Mobile Navigation (Bottom) */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 flex justify-around p-2 z-50 text-xs">
          <button onClick={() => setActiveTab('dashboard')} className={`flex flex-col items-center p-2 ${activeTab === 'dashboard' ? 'text-blue-600' : 'text-slate-500'}`}>
             <LayoutDashboard className="w-6 h-6 mb-1" /> ภาพรวม
          </button>
          <button onClick={() => setActiveTab('bank')} className={`flex flex-col items-center p-2 ${activeTab === 'bank' ? 'text-blue-600' : 'text-slate-500'}`}>
             <Wallet className="w-6 h-6 mb-1" /> ฝากถอน
          </button>
          <button onClick={() => setActiveTab('members')} className={`flex flex-col items-center p-2 ${activeTab === 'members' ? 'text-blue-600' : 'text-slate-500'}`}>
             <Users className="w-6 h-6 mb-1" /> สมาชิก
          </button>
          <button onClick={() => setActiveTab('reports')} className={`flex flex-col items-center p-2 ${activeTab === 'reports' ? 'text-blue-600' : 'text-slate-500'}`}>
             <ClipboardList className="w-6 h-6 mb-1" /> รายงาน
          </button>
          <button onClick={() => setActiveTab('settings')} className={`flex flex-col items-center p-2 ${activeTab === 'settings' ? 'text-blue-600' : 'text-slate-500'}`}>
             <SettingsIcon className="w-6 h-6 mb-1" /> ตั้งค่า
          </button>
      </div>

      {/* Main Content */}
      <main className="flex-1 overflow-auto p-4 md:p-8 pb-20 md:pb-8">
         <div className="max-w-6xl mx-auto h-full">
            {activeTab === 'dashboard' && <DashboardView />}
            {activeTab === 'members' && <MembersView />}
            {activeTab === 'bank' && <BankSystemView />}
            {activeTab === 'reports' && <ReportsView />}
            {activeTab === 'settings' && <SettingsView />}
         </div>
      </main>

      {/* Global Member Detail Modal (Accessible from all views) */}
      {viewMember && (
             <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 z-50">
                <Card className="w-full max-w-2xl max-h-[90vh] flex flex-col bg-slate-50 overflow-hidden">
                    <div className="p-6 bg-white border-b border-slate-200 flex justify-between items-start shrink-0">
                        <div className="flex items-center gap-4">
                            <div className={`w-12 h-12 rounded-full flex items-center justify-center ${
                                viewMember.role === 'STUDENT' ? 'bg-blue-100 text-blue-600' : 
                                viewMember.role === 'TEACHER' ? 'bg-purple-100 text-purple-600' : 'bg-amber-100 text-amber-600'
                            }`}>
                                {viewMember.role === 'STUDENT' && <GraduationCap className="w-6 h-6"/>}
                                {viewMember.role === 'TEACHER' && <User className="w-6 h-6"/>}
                                {viewMember.role === 'OCCUPATION' && <Briefcase className="w-6 h-6"/>}
                            </div>
                            <div>
                                <h3 className="text-xl font-bold text-slate-800">{viewMember.fullName}</h3>
                                <div className="text-slate-500 text-sm flex gap-2 items-center">
                                    <span>ID: {viewMember.displayId}</span>
                                    <span className="w-1 h-1 bg-slate-300 rounded-full"></span>
                                    <span>{viewMember.group}</span>
                                </div>
                            </div>
                        </div>
                        <div className="flex items-center gap-2">
                            <Button onClick={() => handleGoToTransaction(viewMember)} className="shadow-lg text-sm bg-blue-600 hover:bg-blue-700 text-white animate-pulse">
                                <Wallet className="w-4 h-4" /> ทำธุรกรรม
                            </Button>
                            <button onClick={() => setViewMember(null)} className="text-slate-400 hover:text-slate-600 p-2">
                                <X className="w-6 h-6" />
                            </button>
                        </div>
                    </div>
                    
                    <div className="overflow-y-auto p-6 space-y-6">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                            <div className="p-3 bg-blue-50 rounded-lg border border-blue-100">
                                <div className="text-xs text-blue-800 mb-1">เงินออมทรัพย์</div>
                                <div className="text-lg font-bold text-blue-700">{formatCurrency(viewMember.balance)}</div>
                            </div>
                            <div className="p-3 bg-amber-50 rounded-lg border border-amber-100">
                                <div className="text-xs text-amber-800 mb-1">เงินหุ้น</div>
                                <div className="text-lg font-bold text-amber-700">{formatCurrency(viewMember.shareBalance || 0)}</div>
                            </div>
                            <div className="p-3 bg-indigo-50 rounded-lg border border-indigo-100">
                                <div className="text-xs text-indigo-800 mb-1">ฝากประจำ</div>
                                <div className="text-lg font-bold text-indigo-700">
                                    {formatCurrency(viewMember.fixedDeposits.filter(d => d.status === 'ACTIVE').reduce((s, c) => s + c.amount, 0))}
                                </div>
                            </div>
                             <div className="p-3 bg-pink-50 rounded-lg border border-pink-100">
                                <div className="text-xs text-pink-800 mb-1">CSR สะสม</div>
                                <div className="text-lg font-bold text-pink-700">{formatCurrency(viewMember.csrBalance || 0)}</div>
                            </div>
                        </div>
                        
                        {viewMember.loanBalance > 0 && (
                            <div className="p-4 bg-rose-50 border border-rose-100 rounded-lg flex items-center gap-3">
                                <div className="bg-rose-100 p-2 rounded-full text-rose-600"><AlertCircle className="w-5 h-5"/></div>
                                <div>
                                    <div className="text-rose-800 font-bold">มียอดหนี้ค้างชำระ</div>
                                    <div className="text-rose-600 text-sm">{formatCurrency(viewMember.loanBalance)}</div>
                                </div>
                            </div>
                        )}

                        <div>
                            <h4 className="font-bold text-slate-800 mb-3 flex items-center gap-2">
                                <History className="w-4 h-4 text-slate-500" /> ประวัติการทำธุรกรรม
                            </h4>
                            <div className="border border-slate-200 rounded-lg overflow-hidden">
                                <table className="w-full text-sm text-left">
                                    <thead className="bg-slate-50 border-b border-slate-200">
                                        <tr>
                                            <th className="px-4 py-2 text-slate-600">วันที่</th>
                                            <th className="px-4 py-2 text-slate-600">รายการ</th>
                                            <th className="px-4 py-2 text-slate-600 text-right">จำนวน</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {state.transactions
                                            .filter(t => t.memberId === viewMember.id)
                                            .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
                                            .map(t => {
                                                const isPositive = ['DEPOSIT', 'LOAN', 'FIXED_DEPOSIT_OPEN', 'CSR_DONATE', 'SHARE_BUY'].includes(t.type);
                                                return (
                                                <tr key={t.id} className="hover:bg-slate-50">
                                                    <td className="px-4 py-2 text-slate-500">{formatDate(t.timestamp)}</td>
                                                    <td className="px-4 py-2">
                                                        <div className="font-medium text-slate-700">
                                                            {t.type === 'DEPOSIT' && 'ฝากออมทรัพย์'}
                                                            {t.type === 'WITHDRAW' && 'ถอนเงิน'}
                                                            {t.type === 'LOAN' && 'กู้ยืมเงิน'}
                                                            {t.type === 'LOAN_PAYMENT' && 'ชำระหนี้'}
                                                            {t.type === 'SHARE_BUY' && 'ซื้อหุ้น'}
                                                            {t.type === 'SHARE_SELL' && 'ขายหุ้น'}
                                                            {t.type === 'FIXED_DEPOSIT_OPEN' && 'เปิดฝากประจำ'}
                                                            {t.type === 'FIXED_DEPOSIT_CLOSE' && 'ปิดฝากประจำ'}
                                                            {t.type === 'CSR_DONATE' && 'รับเงินบริจาค'}
                                                            {t.type === 'CSR_WITHDRAW' && 'ถอนเงินบริจาค'}
                                                        </div>
                                                        {t.note && <div className="text-xs text-slate-400">{t.note}</div>}
                                                    </td>
                                                    <td className={`px-4 py-2 text-right font-medium ${isPositive ? 'text-emerald-600' : 'text-rose-600'}`}>
                                                        {isPositive ? '+' : '-'}{formatCurrency(t.amount)}
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                        {state.transactions.filter(t => t.memberId === viewMember.id).length === 0 && (
                                            <tr><td colSpan={3} className="text-center py-6 text-slate-400">ยังไม่มีประวัติรายการ</td></tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </div>

                         <div className="pt-4 border-t border-slate-100 flex justify-end">
                            <Button 
                                variant="danger" 
                                className="bg-rose-50 text-rose-600 hover:bg-rose-100 hover:text-rose-700 border border-rose-200"
                                onClick={() => deleteMember(viewMember.id)}
                            >
                                <Trash2 className="w-4 h-4" /> ลบสมาชิกรายนี้
                            </Button>
                        </div>
                    </div>
                </Card>
            </div>
      )}
    </div>
  );
}
