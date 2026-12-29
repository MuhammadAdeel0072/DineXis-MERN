import React, { useState, useEffect, useCallback } from 'react';
import {
    FileText,
    Download,
    Calendar,
    TrendingUp,
    Users,
    DollarSign,
    RefreshCcw,
    ChevronDown
} from 'lucide-react';
import { motion } from 'framer-motion';
import api, { socket } from '../services/api';
import toast from 'react-hot-toast';
import { useAuth } from '../hooks/useAuth';

const containerVariants = {
    hidden: { opacity: 0 },
    visible: { opacity: 1, transition: { staggerChildren: 0.1 } }
};
const itemVariants = {
    hidden: { y: 20, opacity: 0 },
    visible: { y: 0, opacity: 1, transition: { duration: 0.4 } }
};

const NO_DATES = { startDate: '', endDate: '' };

const ReportManagement = () => {
    const { can } = useAuth();
    const [reportType, setReportType] = useState('sales');
    const [dateRange, setDateRange] = useState(null); // known once the business day is
    const [reportData, setReportData] = useState(null);
    const [loading, setLoading] = useState(false);
    const [loadError, setLoadError] = useState('');
    const [exporting, setExporting] = useState('');

    const loadBusinessDay = useCallback(() => api.get('/settings')
        .then(({ data }) => {
            const start = new Date(new Date(data.businessDate).getTime() - 30 * 24 * 3600 * 1000);
            setDateRange({ startDate: start.toISOString().slice(0, 10), endDate: data.businessDate });
        })
        .catch(() => setLoadError('This report could not be loaded. Check your connection and try again.')), []);
    useEffect(() => { loadBusinessDay(); }, [loadBusinessDay]);

    const dates = dateRange || NO_DATES;
    const dateError = dateRange?.startDate && dateRange.endDate && dateRange.endDate < dateRange.startDate
        ? 'End date must be on or after the start date.'
        : '';

    const fetchReportData = useCallback(async (reset = false) => {
        if (dateError || !dateRange) return;
        if (reset) setReportData(null);
        setLoading(true);
        setLoadError('');
        // Do not reset reportData here to avoid flickering during real-time updates

        try {
            const endpoint = `/reports/${reportType === 'daily' ? 'daily-closing' : reportType}`;
            const { data } = await api.get(endpoint, { params: dateRange });
            setReportData(data);
        } catch (error) {
            console.error('Fetch Error:', error);
            setLoadError('This report could not be loaded. Check your connection and try again.');
        } finally {
            setLoading(false);
        }
    }, [reportType, dateRange, dateError]);

    useEffect(() => {
        fetchReportData(true); // Reset data when reportType changes

        const handleLiveUpdate = () => {
            fetchReportData(false); // Don't reset for real-time updates
        };

        socket.on('NEW_ORDER', handleLiveUpdate);
        socket.on('adminAction', handleLiveUpdate);
        socket.on('inventoryAlert', handleLiveUpdate);

        return () => {
            socket.off('NEW_ORDER', handleLiveUpdate);
            socket.off('adminAction', handleLiveUpdate);
            socket.off('inventoryAlert', handleLiveUpdate);
        };
    }, [fetchReportData]);

    const handleExport = async (format) => {
        if (exporting || dateError) return;
        setExporting(format);
        try {
            const endpoint = `/reports/export/${reportType}/${format}`;
            const params = dateRange;

            toast.loading(`Preparing your ${format === 'excel' ? 'Excel' : 'PDF'} report...`, { id: 'export-toast' });

            const response = await api.get(endpoint, {
                params,
                responseType: 'blob'
            });

            // Extract filename from content-disposition if possible, or generate one
            const contentDisposition = response.headers['content-disposition'];
            let fileName = `${reportType}_report_${new Date().toISOString().split('T')[0]}.${format === 'excel' ? 'xlsx' : 'pdf'}`;

            if (contentDisposition) {
                const fileNameMatch = contentDisposition.match(/filename=(.+)/);
                if (fileNameMatch) fileName = fileNameMatch[1].replace(/["']/g, '').trim();
            }

            const url = window.URL.createObjectURL(new Blob([response.data]));
            const link = document.createElement('a');
            link.href = url;
            link.setAttribute('download', fileName);
            document.body.appendChild(link);
            link.click();
            link.remove();
            window.URL.revokeObjectURL(url);

            toast.success(`${format === 'excel' ? 'Excel' : 'PDF'} report downloaded.`, { id: 'export-toast' });
        } catch (error) {
            console.error('Export Error:', error);
            toast.error('The report could not be exported. Check your connection and try again.', { id: 'export-toast' });
        } finally {
            setExporting('');
        }
    };

    const tabs = [
        { id: 'sales', name: 'Sales', icon: TrendingUp },
        { id: 'staff', name: 'Staff', icon: Users },
        { id: 'finance', name: 'Financial', icon: DollarSign },
        { id: 'daily', name: 'Daily Closing', icon: FileText },
    ].filter((tab) => tab.id === 'sales' || can('owner')); // expenses and staff figures are the owner's

    const renderContent = () => {
        if (loading && !reportData) return (
            <div role="status" aria-label="Loading report" className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {[0, 1, 2].map((i) => <div key={i} className="dx-skeleton h-36" />)}
                </div>
                <div className="dx-skeleton h-64" />
                <span className="sr-only">Loading report…</span>
            </div>
        );

        if (!reportData) return (
            <div className="dx-empty glass rounded-3xl border border-white/5">
                <p className="font-bold text-soft-white">No report data for this period</p>
                <p className="text-sm mt-2">Try a wider date range, or choose “All time”.</p>
            </div>
        );

        switch (reportType) {
            case 'sales':
                return (
                    <div className="space-y-6 md:space-y-10">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                            <KPI data={reportData.totalSales} label="Sales" format="Rs. " color="text-emerald-400" />
                            <KPI data={reportData.refunds} label="Refunds" format="Rs. " color="text-crimson" />
                            <KPI data={reportData.orderCount} label="Orders placed" color="text-gold" />
                        </div>
                        <p className="text-sm text-muted">Sales are payments received in this period, less tax (Rs. {(reportData.tax || 0).toLocaleString()}) and refunds. Unpaid orders are listed but not counted.</p>

                        {/* Payment Breakdown */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                            {Object.entries(reportData.paymentBreakdown || {}).map(([method, stats]) => (
                                <div key={method} className="bg-white/5 border border-white/5 p-4 rounded-2xl flex justify-between items-center gap-3 min-w-0">
                                    <div className="space-y-1 min-w-0">
                                        <p className="text-xs uppercase font-black text-muted break-words">{method}</p>
                                        <p className="text-sm font-bold text-soft-white">{stats.count} {stats.count === 1 ? 'payment' : 'payments'}</p>
                                    </div>
                                    <div className="text-right shrink-0">
                                        <p className="text-xs font-bold text-emerald-400 break-words">Rs. {stats.total.toLocaleString()}</p>
                                    </div>
                                </div>
                            ))}
                        </div>

                        {reportData.orders?.length < reportData.orderCount && <p className="text-sm text-muted">The newest {reportData.orders.length} of {reportData.orderCount} orders. The figures above count all of them; download the file for the full list.</p>}
                        <Table
                            headers={['Order ID', 'Date', 'Customer', 'Amount', 'Method', 'Status']}
                            rows={Array.isArray(reportData.orders) ? reportData.orders.map(o => [o.orderNumber, new Date(o.createdAt).toLocaleDateString(), o.customerName || 'Guest', `Rs. ${o.totalPrice}`, o.paymentMethod, o.status === 'CANCELLED' ? 'Cancelled' : o.refundedAmount > 0 ? 'Refunded' : o.isPaid ? 'Paid' : o.paidAmount > 0 ? 'Partly paid' : 'Not paid']) : []}
                        />
                    </div>
                );
            case 'staff':
                return (
                    <Table
                        headers={['Name', 'Role', 'Orders', 'Value', 'Present', 'Absent', 'Late']}
                        rows={Array.isArray(reportData) ? reportData.map(s => [
                            s.name,
                            s.role?.toUpperCase(),
                            s.ordersCount || 0,
                            `Rs. ${(s.totalValue || 0).toLocaleString()}`,
                            <span className="text-emerald-400">{s.attendance?.Present || 0}</span>,
                            <span className="text-crimson">{s.attendance?.Absent || 0}</span>,
                            <span className="text-gold">{s.attendance?.Late || 0}</span>
                        ]) : []}
                    />
                );

            case 'finance':
                return (
                    <div className="space-y-6 md:space-y-10">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                            <KPI data={reportData.totalIncome} label="Sales" format="Rs. " color="text-emerald-400" />
                            <KPI data={reportData.totalExpenses} label="Expenses" format="Rs. " color="text-crimson" />
                            <KPI data={reportData.netProfit} label="Sales less expenses" format="Rs. " color="text-gold" />
                        </div>
                        <p className="text-sm text-muted">{reportData.note}</p>
                        <Table
                            headers={['Title', 'Category', 'Amount', 'Date']}
                            rows={Array.isArray(reportData.expenseItems) ? reportData.expenseItems.map(e => [e.title, e.category, `Rs. ${e.amount}`, new Date(e.date).toLocaleDateString()]) : []}
                        />
                    </div>
                );
            case 'daily':
                return (
                    <div className="space-y-6 md:space-y-10">
                        <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                            <KPI data={reportData.totalOrders} label="Orders" />
                            <KPI data={reportData.totalSales} label="Sales" format="Rs. " color="text-emerald-400" />
                            <KPI data={reportData.totalExpenses} label="Expenses" format="Rs. " color="text-crimson" />
                            <KPI data={reportData.finalProfit} label="Sales less expenses" format="Rs. " color="text-gold" />
                        </div>
                        <p className="text-sm text-muted">{reportData.note}</p>
                        {reportData.orders?.length < reportData.totalOrders && <p className="text-sm text-muted">The newest {reportData.orders.length} of {reportData.totalOrders} orders. The figures above count all of them.</p>}
                        <Table
                            headers={['Ref Name', 'Amount', 'Type']}
                            rows={[
                                ...(Array.isArray(reportData.orders) ? reportData.orders.map(o => [o.number, `Rs. ${o.amount}`, { PAID: 'Paid order', CANCELLED: 'Cancelled order' }[o.status] || 'Unpaid order']) : []),
                                ...(Array.isArray(reportData.expenses) ? reportData.expenses.map(e => [e.title, `Rs. ${e.amount}`, 'Expense']) : [])
                            ]}
                        />
                    </div>
                );
            default:
                return null;
        }
    };

    return (
        <motion.div 
            variants={containerVariants} 
            initial="hidden" 
            animate="visible" 
            className="max-w-6xl mx-auto pt-2 pb-6 md:pb-10 px-0 sm:px-4 space-y-6 md:space-y-10"
        >
            {/* Heading - Left Aligned for consistency */}
            <motion.div variants={itemVariants} className="text-left space-y-1">
                <h1 className="text-2xl sm:text-3xl md:text-4xl font-serif font-black tracking-tighter text-soft-white">Reports <span className="text-gold">Centre</span></h1>
                <p className="text-muted text-sm mt-2">Sales, staff, finance and daily closing reports. Pick a report and date range, then export if needed.</p>
            </motion.div>

            {/* Tab Navigation - Updated to match Staff Management */}
            <motion.div variants={itemVariants} className="flex flex-wrap gap-2" role="group" aria-label="Report type">
                {tabs.map(tab => (
                    <button
                        key={tab.id}
                        type="button"
                        aria-pressed={reportType === tab.id}
                        onClick={() => setReportType(tab.id)}
                        className={`flex items-center justify-center sm:justify-start gap-2 sm:gap-3 min-h-[44px] flex-1 basis-[calc(50%-0.25rem)] sm:flex-none sm:basis-auto px-3 sm:px-6 py-3.5 rounded-xl text-sm sm:text-base font-bold transition-all duration-300 border ${reportType === tab.id
                            ? 'bg-gold/10 text-gold border-gold/20 shadow-[0_0_20px_rgba(212,175,55,0.15)]'
                            : 'text-soft-white/50 border-white/5 hover:bg-white/5 hover:text-soft-white/80'
                            }`}
                    >
                        <tab.icon className="w-5 h-5 shrink-0" aria-hidden="true" />
                        <span className="break-words">{tab.name}</span>
                    </button>
                ))}
            </motion.div>

            {/* Simple Actions Row */}
            <motion.div variants={itemVariants} className="flex flex-col md:flex-row justify-between items-stretch md:items-center gap-5 md:gap-6 bg-white/5 p-4 sm:p-6 rounded-3xl border border-white/5">
                <div className="flex items-center gap-3 sm:gap-4 flex-wrap w-full md:w-auto min-w-0">
                    <button
                        type="button"
                        aria-pressed={!dates.startDate && !dates.endDate}
                        onClick={() => setDateRange({ startDate: '', endDate: '' })}
                        className={`min-h-[44px] text-xs font-black uppercase tracking-widest px-4 py-2 rounded-xl border transition-all ${!dates.startDate && !dates.endDate ? 'bg-gold/10 text-gold border-gold/20' : 'border-white/10 text-muted hover:border-gold/30 hover:text-gold'}`}
                    >
                        All time
                    </button>

                    <div className="h-4 w-px bg-white/10 hidden md:block" />

                    <div className="flex items-center gap-2 sm:gap-3 flex-1 min-w-[10rem]">
                        <Calendar className="w-4 h-4 shrink-0 text-gold" aria-hidden="true" />
                        <label htmlFor="report-start-date" className="text-xs font-bold text-muted">From</label>
                        <input
                            id="report-start-date"
                            type="date"
                            aria-invalid={dateError ? true : undefined}
                            aria-describedby={dateError ? 'report-date-error' : undefined}
                            className="dx-input !w-full min-w-0 !min-h-[44px] !py-2 !px-3 [color-scheme:dark]"
                            value={dates.startDate}
                            onChange={e => setDateRange({ ...dates, startDate: e.target.value })}
                        />
                    </div>
                    <span className="text-muted text-xs" aria-hidden="true">to</span>
                    <div className="flex items-center gap-2 sm:gap-3 flex-1 min-w-[10rem]">
                        <label htmlFor="report-end-date" className="text-xs font-bold text-muted">To</label>
                        <input
                            id="report-end-date"
                            type="date"
                            min={dates.startDate || undefined}
                            aria-invalid={dateError ? true : undefined}
                            aria-describedby={dateError ? 'report-date-error' : undefined}
                            className="dx-input !w-full min-w-0 !min-h-[44px] !py-2 !px-3 [color-scheme:dark]"
                            value={dates.endDate}
                            onChange={e => setDateRange({ ...dates, endDate: e.target.value })}
                        />
                    </div>
                </div>

                <div className="flex gap-2 w-full md:w-auto shrink-0">
                    <button
                        type="button"
                        onClick={() => handleExport('pdf')}
                        disabled={Boolean(exporting) || Boolean(dateError)}
                        aria-busy={exporting === 'pdf' || undefined}
                        aria-label="Download this report as a PDF"
                        className="flex flex-1 md:flex-none items-center justify-center gap-2 min-h-[44px] px-4 sm:px-6 py-3 bg-crimson/10 border border-crimson/20 text-crimson rounded-xl text-xs font-bold hover:bg-crimson/20 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        <Download className="w-4 h-4" aria-hidden="true" /> {exporting === 'pdf' ? 'Preparing…' : 'PDF'}
                    </button>
                    <button
                        type="button"
                        onClick={() => handleExport('excel')}
                        disabled={Boolean(exporting) || Boolean(dateError)}
                        aria-busy={exporting === 'excel' || undefined}
                        aria-label="Download this report as an Excel file"
                        className="flex flex-1 md:flex-none items-center justify-center gap-2 min-h-[44px] px-4 sm:px-6 py-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 rounded-xl text-xs font-bold hover:bg-emerald-500/20 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        <FileText className="w-4 h-4" aria-hidden="true" /> {exporting === 'excel' ? 'Preparing…' : 'Excel'}
                    </button>
                </div>
            </motion.div>

            {dateError && (
                <p id="report-date-error" role="alert" className="dx-alert-error !py-3 text-sm">{dateError}</p>
            )}
            {loadError && (
                <div className="dx-alert-error" role="alert">
                    <p className="flex-1 text-sm">{loadError}</p>
                    <button type="button" onClick={() => (dateRange ? fetchReportData(true) : loadBusinessDay())} className="dx-btn-ghost shrink-0">
                        <RefreshCcw className="w-4 h-4" aria-hidden="true" /> Try again
                    </button>
                </div>
            )}

            {/* Main Content Area */}
            <div className="animate-in fade-in slide-in-from-bottom-5 duration-700">
                {renderContent()}
            </div>
        </motion.div>
    );
};

// Reusable KPI Component (Simple & Large)
const KPI = ({ data, label, format = '', color = 'text-soft-white' }) => (
    <div className="flex flex-col items-center justify-center p-5 sm:p-8 bg-white/5 rounded-3xl border border-white/5 min-w-0">
        <p className="text-xs uppercase tracking-[0.2em] font-black text-muted mb-2">{label}</p>
        <p className={`text-2xl sm:text-4xl font-sans font-bold break-words text-center max-w-full ${color}`}>
            {format}{(data ?? 0).toLocaleString()}
        </p>
    </div>
);

const Table = ({ headers, rows }) => {
    const [page, setPage] = React.useState(1);
    const [limit, setLimit] = React.useState(10);
    
    React.useEffect(() => {
        setPage(1);
    }, [rows.length, limit]);

    const totalRecords = rows.length;
    const totalPages = Math.ceil(totalRecords / limit) || 1;
    const currentRows = rows.slice((page - 1) * limit, page * limit);

    return (
        <div className="glass rounded-2xl border border-white/5 overflow-hidden shadow-2xl">
            <div className="dx-table-wrap">
                <table className="w-full text-left border-separate border-spacing-0">
                    <caption className="sr-only">Report details</caption>
                    <thead>
                        <tr className="bg-[#1A1A1A]">
                            {headers.map((h, i) => {
                                const hLower = String(h).toLowerCase();
                                const isPrimary = hLower.includes('name') || hLower.includes('title') || hLower.includes('customer') || hLower.includes('item');
                                return (
                                    <th
                                        scope="col"
                                        key={i} 
                                        className={`text-left py-4 sm:py-6 px-4 sm:px-8 text-xs sm:text-sm font-black uppercase tracking-[0.12em] sm:tracking-[0.2em] text-gold border-b border-white/5 ${i === 0 ? 'rounded-tl-2xl' : ''} ${i === headers.length - 1 ? 'rounded-tr-2xl' : ''} ${!isPrimary ? 'whitespace-nowrap' : 'min-w-[150px]'}`}
                                    >
                                        {h}
                                    </th>
                                );
                            })}
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                        {currentRows.map((row, i) => (
                            <tr key={i} className="hover:bg-white/[0.02] transition-colors group">
                                {row.map((cell, j) => {
                                    const hLower = String(headers[j] || '').toLowerCase();
                                    const isPrimary = hLower.includes('name') || hLower.includes('title') || hLower.includes('customer') || hLower.includes('item');
                                    return (
                                        <td key={j} className={`px-4 sm:px-8 py-4 sm:py-6 text-[13px] font-medium text-soft-white group-hover:text-gold transition-colors ${!isPrimary ? 'whitespace-nowrap' : 'break-words min-w-[150px] leading-relaxed'}`}>
                                            {cell}
                                        </td>
                                    );
                                })}
                            </tr>
                        ))}
                        {currentRows.length === 0 && (
                            <tr>
                                <td colSpan={headers.length} className="dx-empty">No entries in the selected date range. Try a wider range or “All time”.</td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>

            {/* Pagination */}
            {totalRecords > 0 && (
                <div className="flex flex-col sm:flex-row flex-wrap items-center justify-center sm:justify-between px-4 sm:px-6 py-4 border-t border-white/5 gap-4 bg-[#1A1A1A]">
                    <div className="flex items-center gap-3">
                        <label htmlFor="report-page-size" className="text-xs font-bold text-muted uppercase tracking-widest">Show</label>
                        <div className="relative group">
                            <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 w-3 h-3 text-gold/60 pointer-events-none" />
                            <select
                                id="report-page-size"
                                value={limit} 
                                onChange={e => setLimit(Number(e.target.value))}
                                className="bg-charcoal border border-white/10 rounded-lg pl-3 pr-8 min-h-[44px] text-xs font-bold text-white focus:outline-none focus:border-gold/40 hover:border-white/20 transition-all cursor-pointer appearance-none"
                            >
                                {[5, 10, 25, 50].map(size => (
                                    <option key={size} value={size} className="bg-black text-white">{size}</option>
                                ))}
                            </select>
                        </div>
                        <span className="text-xs font-bold text-muted uppercase tracking-widest">entries</span>
                    </div>
                    
                    <div className="text-xs font-bold text-muted uppercase tracking-widest text-center break-words">
                        Showing {Math.min((page - 1) * limit + 1, totalRecords)}–{Math.min(page * limit, totalRecords)} of <span className="text-white">{totalRecords}</span> entries
                    </div>

                    <div className="flex flex-wrap items-center justify-center gap-1">
                        <button
                            type="button"
                            disabled={page <= 1}
                            onClick={() => setPage(p => p - 1)}
                            aria-label="Previous page"
                            className="flex items-center justify-center min-h-[44px] min-w-[44px] px-3 rounded-lg border border-white/10 text-xs font-bold uppercase tracking-wider text-soft-white hover:bg-white/5 disabled:opacity-40 disabled:hover:bg-transparent transition-all"
                        >
                            Prev
                        </button>
                        
                        <div className="flex flex-wrap items-center justify-center px-1 sm:px-2 gap-1">
                            {Array.from({ length: totalPages }, (_, i) => i + 1).map(pageNum => {
                                if (
                                    pageNum === 1 || 
                                    pageNum === totalPages || 
                                    (pageNum >= page - 1 && pageNum <= page + 1)
                                ) {
                                    return (
                                        <button
                                            type="button"
                                            key={pageNum}
                                            onClick={() => setPage(pageNum)}
                                            aria-label={`Page ${pageNum}`}
                                            aria-current={pageNum === page ? 'page' : undefined}
                                            className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg text-xs font-bold transition-all ${
                                                pageNum === page 
                                                    ? 'bg-gold text-charcoal' 
                                                    : 'text-soft-white/60 hover:bg-white/5 hover:text-white'
                                            }`}
                                        >
                                            {pageNum}
                                        </button>
                                    );
                                } else if (
                                    pageNum === page - 2 || 
                                    pageNum === page + 2
                                ) {
                                    return <span key={pageNum} aria-hidden="true" className="text-muted text-xs px-1">...</span>;
                                }
                                return null;
                            })}
                        </div>

                        <button
                            type="button"
                            disabled={page >= totalPages}
                            onClick={() => setPage(p => p + 1)}
                            aria-label="Next page"
                            className="flex items-center justify-center min-h-[44px] min-w-[44px] px-3 rounded-lg border border-white/10 text-xs font-bold uppercase tracking-wider text-soft-white hover:bg-white/5 disabled:opacity-40 disabled:hover:bg-transparent transition-all"
                        >
                            Next
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
};

export default ReportManagement;
