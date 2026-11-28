import {
  CashflowSummary,
  CreditDatabase,
  QualityLabel,
  Transaction,
} from './types';
import { hashDemoPassword } from '../services/validation';

function buildCashflowForApp(
  appRef: string,
  txns: Transaction[],
  generatedAt: string
): CashflowSummary[] {
  const qualityRank: Record<QualityLabel, number> = {
    incomplete: 0,
    unverified: 1,
    estimated: 2,
    verified: 3,
  };
  const byMonth = new Map<string, Transaction[]>();
  for (const t of txns) {
    if (t.application_ref !== appRef) continue;
    const m = t.txn_date.slice(0, 7);
    const list = byMonth.get(m) ?? [];
    list.push(t);
    byMonth.set(m, list);
  }
  const monthNames: Record<string, string> = {
    '04': 'Apr',
    '05': 'May',
    '06': 'Jun',
    '07': 'Jul',
    '08': 'Aug',
    '09': 'Sep',
    '10': 'Oct',
    '11': 'Nov',
  };
  return Array.from(byMonth.keys())
    .sort()
    .map((m, idx) => {
      const rows = byMonth.get(m)!;
      const inflow = rows
        .filter((r) => r.direction === 'inflow')
        .reduce((acc, r) => acc + r.amount, 0);
      const outflow = rows
        .filter((r) => r.direction === 'outflow')
        .reduce((acc, r) => acc + r.amount, 0);
      let weakest: QualityLabel = 'verified';
      for (const r of rows) {
        if (qualityRank[r.quality_label] < qualityRank[weakest]) {
          weakest = r.quality_label;
        }
      }
      const affectedCount = rows.filter((r) => r.quality_label === weakest).length;
      const pct = Math.round((affectedCount / rows.length) * 100);
      const mm = m.slice(5, 7);
      return {
        summary_id: `sum-${appRef}-${idx + 1}`,
        application_ref: appRef,
        month: m,
        month_label: monthNames[mm] ?? m,
        total_inflow: inflow,
        total_outflow: outflow,
        net_cash_flow: inflow - outflow,
        quality_label: weakest,
        quality_note:
          weakest === 'verified'
            ? `100% of ${rows.length} rows verified`
            : `${pct}% (${affectedCount}/${rows.length} rows) ${weakest}`,
        generated_at: generatedAt,
      };
    });
}

function createSeedTransactions(): Transaction[] {
  const txns: Transaction[] = [];
  let seq = 1;
  const pushTxn = (
    application_ref: string,
    document_id: string | null,
    txn_date: string,
    amount: number,
    direction: 'inflow' | 'outflow',
    category: string,
    source: 'cash_book' | 'mobile_money' | 'bank',
    quality_label: QualityLabel,
    entered_by = 'usr-efua'
  ) => {
    txns.push({
      transaction_id: `txn-${String(seq++).padStart(3, '0')}`,
      application_ref,
      document_id,
      txn_date,
      amount,
      direction,
      category,
      source,
      quality_label,
      entered_by,
    });
  };

  // --- MCB-0001: Adwoa Fresh Foods (Complete, healthy 6 months Apr-Sep, ~24 transactions) ---
  const mcb1Months: Array<[string, number, number, number, number]> = [
    ['2026-04', 24000, 14000, 18500, 11000],
    ['2026-05', 26500, 15500, 19200, 11800],
    ['2026-06', 28000, 16000, 20400, 12200],
    ['2026-07', 29500, 17500, 21000, 12900],
    ['2026-08', 31000, 18000, 22400, 13400],
    ['2026-09', 32500, 19500, 23000, 13800],
  ];
  for (const [ym, bankIn, momoIn, bankOut, cashOut] of mcb1Months) {
    pushTxn('MCB-0001', 'doc-001-bank', `${ym}-05`, bankIn, 'inflow', 'Wholesale produce sales', 'bank', 'verified');
    pushTxn('MCB-0001', 'doc-001-momo', `${ym}-12`, momoIn, 'inflow', 'Retail mobile money sales', 'mobile_money', 'verified');
    pushTxn('MCB-0001', 'doc-001-bank', `${ym}-18`, bankOut, 'outflow', 'Supplier inventory purchase', 'bank', 'verified');
    pushTxn('MCB-0001', 'doc-001-cash', `${ym}-24`, cashOut, 'outflow', 'Transport & stall rent', 'cash_book', 'verified');
  }

  // --- MCB-0002: Kwame Tailoring Works (Incomplete, ~18 transactions across Apr-Sep) ---
  const mcb2Months: Array<[string, number, number, number]> = [
    ['2026-04', 11200, 4800, 9500],
    ['2026-05', 12400, 5100, 10200],
    ['2026-06', 11800, 4900, 9800],
    ['2026-07', 13100, 5400, 10600],
    ['2026-08', 12600, 5200, 10400],
    ['2026-09', 13900, 5600, 11100],
  ];
  for (const [ym, momoIn, cashIn, cashOut] of mcb2Months) {
    pushTxn('MCB-0002', 'doc-002-momo', `${ym}-07`, momoIn, 'inflow', 'Uniform & tailoring orders', 'mobile_money', 'verified');
    pushTxn('MCB-0002', 'doc-002-cash', `${ym}-16`, cashIn, 'inflow', 'Walk-in cash tailoring', 'cash_book', 'incomplete');
    pushTxn('MCB-0002', 'doc-002-cash', `${ym}-25`, cashOut, 'outflow', 'Fabric & thread supplies', 'cash_book', 'estimated');
  }

  // --- MCB-0003: Ama Traders (Exact Scene 6 figures + August GHS 6,200 discrepancy between cash_book and mobile_money) ---
  // June: Inflows 31,400 | Outflows 27,900 | Net +3,500 | Verified
  pushTxn('MCB-0003', 'doc-003-bank', '2026-06-04', 18400, 'inflow', 'Market stall wholesale sales', 'bank', 'verified');
  pushTxn('MCB-0003', 'doc-003-momo', '2026-06-14', 13000, 'inflow', 'Mobile money customer receipts', 'mobile_money', 'verified');
  pushTxn('MCB-0003', 'doc-003-bank', '2026-06-20', 19200, 'outflow', 'Imported goods restock', 'bank', 'verified');
  pushTxn('MCB-0003', 'doc-003-cash', '2026-06-27', 8700, 'outflow', 'Shop wages & utilities', 'cash_book', 'verified');

  // July: Inflows 29,800 | Outflows 28,600 | Net +1,200 | Estimated
  pushTxn('MCB-0003', 'doc-003-bank', '2026-07-05', 16200, 'inflow', 'Market stall wholesale sales', 'bank', 'verified');
  pushTxn('MCB-0003', 'doc-003-momo', '2026-07-15', 13600, 'inflow', 'Mobile money customer receipts', 'mobile_money', 'estimated');
  pushTxn('MCB-0003', 'doc-003-bank', '2026-07-21', 19800, 'outflow', 'Imported goods restock', 'bank', 'verified');
  pushTxn('MCB-0003', 'doc-003-cash', '2026-07-28', 8800, 'outflow', 'Shop wages & utilities', 'cash_book', 'estimated');

  // August: Inflows 26,100 | Outflows 27,300 | Net -1,200 | Unverified
  // Note deliberate GHS 6,200 discrepancy between cash_book (16,150 total) and mobile_money (9,950 total) -> 16,150 - 9,950 = 6,200!
  pushTxn('MCB-0003', 'doc-003-momo', '2026-08-06', 9950, 'inflow', 'Mobile money sales settlement', 'mobile_money', 'unverified');
  pushTxn('MCB-0003', 'doc-003-cash', '2026-08-12', 16150, 'inflow', 'Cash book recorded receipts', 'cash_book', 'unverified');
  pushTxn('MCB-0003', 'doc-003-bank', '2026-08-19', 18900, 'outflow', 'Supplier invoice payments', 'bank', 'verified');
  pushTxn('MCB-0003', 'doc-003-cash', '2026-08-26', 8400, 'outflow', 'Transport, rent & market levies', 'cash_book', 'estimated');

  // September: Inflows 24,500 | Outflows 26,900 | Net -2,400 | Estimated
  pushTxn('MCB-0003', 'doc-003-bank', '2026-09-05', 13500, 'inflow', 'Market stall wholesale sales', 'bank', 'verified');
  pushTxn('MCB-0003', 'doc-003-momo', '2026-09-14', 11000, 'inflow', 'Mobile money customer receipts', 'mobile_money', 'estimated');
  pushTxn('MCB-0003', 'doc-003-bank', '2026-09-20', 18400, 'outflow', 'Supplier invoice payments', 'bank', 'verified');
  pushTxn('MCB-0003', 'doc-003-cash', '2026-09-27', 8500, 'outflow', 'Shop wages & utilities', 'cash_book', 'estimated');

  // --- MCB-0004: Serwaa Bakery (Customer Portal application, 6 months Apr-Sep, statements add up to GHS 538,200 annualised / ~18 transactions) ---
  const mcb4Months: Array<[string, number, number, number]> = [
    ['2026-04', 27400, 17400, 29100],
    ['2026-05', 28100, 16900, 29800],
    ['2026-06', 28500, 16200, 30400],
    ['2026-07', 27900, 16800, 29500],
    ['2026-08', 29200, 16100, 30900],
    ['2026-09', 28600, 17000, 30200],
  ];
  for (const [ym, momoIn, cashIn, cashOut] of mcb4Months) {
    pushTxn('MCB-0004', 'doc-004-momo', `${ym}-08`, momoIn, 'inflow', 'Bakery delivery & cafe orders', 'mobile_money', 'verified', 'cust-yaa');
    pushTxn('MCB-0004', 'doc-004-cash', `${ym}-17`, cashIn, 'inflow', 'Counter bread & pastry sales', 'cash_book', 'incomplete', 'cust-yaa');
    pushTxn('MCB-0004', 'doc-004-cash', `${ym}-26`, cashOut, 'outflow', 'Flour, sugar, butter & LPG', 'cash_book', 'estimated', 'cust-yaa');
  }

  // --- MCB-0005: Asante Poultry Farm (Manager authority GHS 250,000, 18 transactions across Apr-Sep) ---
  const mcb5Months: Array<[string, number, number, number]> = [
    ['2026-04', 44000, 18000, 41000],
    ['2026-05', 46500, 19500, 43200],
    ['2026-06', 48000, 21000, 44500],
    ['2026-07', 51000, 22000, 46000],
    ['2026-08', 49500, 21500, 45800],
    ['2026-09', 53000, 23000, 47500],
  ];
  for (const [ym, bankIn, momoIn, bankOut] of mcb5Months) {
    pushTxn('MCB-0005', 'doc-005-bank', `${ym}-06`, bankIn, 'inflow', 'Crate egg & poultry supply', 'bank', 'verified');
    pushTxn('MCB-0005', 'doc-005-momo', `${ym}-15`, momoIn, 'inflow', 'Distributor MoMo settlements', 'mobile_money', 'verified');
    pushTxn('MCB-0005', 'doc-005-bank', `${ym}-24`, bankOut, 'outflow', 'Feed, chicks & veterinary supplies', 'bank', 'verified');
  }

  return txns;
}

export function createSeedDatabase(): CreditDatabase {
  const txns = createSeedTransactions();
  const nowIso = '2026-11-14T14:00:00.000Z';

  const cashflowSummaries = [
    ...buildCashflowForApp('MCB-0001', txns, nowIso),
    ...buildCashflowForApp('MCB-0002', txns, nowIso),
    ...buildCashflowForApp('MCB-0003', txns, nowIso),
    ...buildCashflowForApp('MCB-0004', txns, nowIso),
    ...buildCashflowForApp('MCB-0005', txns, nowIso),
  ];

  return {
    roles: [
      {
        role_id: 'role-co',
        role_name: 'credit_officer',
        display_name: 'Credit Officer',
        decision_limit: 150000,
      },
      {
        role_id: 'role-cm',
        role_name: 'credit_manager',
        display_name: 'SME Credit Manager',
        decision_limit: 500000,
      },
      {
        role_id: 'role-rc',
        role_name: 'risk_compliance',
        display_name: 'Risk and Compliance',
        decision_limit: null,
      },
      {
        role_id: 'role-it',
        role_name: 'it_admin',
        display_name: 'IT Administrator',
        decision_limit: null,
      },
    ],
    app_users: [
      {
        user_id: 'usr-efua',
        role_id: 'role-co',
        role_name: 'credit_officer',
        full_name: 'Efua Boateng',
        email: 'efua.boateng@meridian.example',
        active: true,
      },
      {
        user_id: 'usr-nana',
        role_id: 'role-cm',
        role_name: 'credit_manager',
        full_name: 'Nana Owusu',
        email: 'nana.owusu@meridian.example',
        active: true,
      },
      {
        user_id: 'usr-abena',
        role_id: 'role-rc',
        role_name: 'risk_compliance',
        full_name: 'Abena Mensah',
        email: 'abena.mensah@meridian.example',
        active: true,
      },
      {
        user_id: 'usr-kwesi',
        role_id: 'role-it',
        role_name: 'it_admin',
        full_name: 'K. Admin',
        email: 'k.admin@meridian.example',
        active: true,
      },
    ],
    customer_accounts: [
      {
        customer_id: 'cust-yaa',
        full_name: 'Yaa Serwaa',
        mobile_no: '024 555 0148',
        email: 'yaa@serwaabakery.example',
        password_hash: hashDemoPassword('Meridian2026!'),
        consent_version: 'v2.1 (Nov 2026 - Act 843)',
        consented_at: '2026-11-02T09:15:00.000Z',
        failed_attempts: 0,
        locked_until: null,
        locked_by_admin: false,
        created_at: '2026-11-02T09:15:00.000Z',
      },
      {
        customer_id: 'cust-kwame',
        full_name: 'Kwame Mensah',
        mobile_no: '020 555 0192',
        email: 'kwame@kwametailoring.example',
        password_hash: hashDemoPassword('Tailor2026!'),
        consent_version: 'v2.1 (Nov 2026 - Act 843)',
        consented_at: '2026-11-05T10:30:00.000Z',
        failed_attempts: 0,
        locked_until: null,
        locked_by_admin: false,
        created_at: '2026-11-05T10:30:00.000Z',
      },
    ],
    businesses: [
      {
        business_id: 'bus-001',
        legal_name: 'Adwoa Fresh Foods',
        registration_no: 'BN-2018-31042',
        tin: 'P0019283741',
        sector: 'Agribusiness & Food Distribution',
        owner_name: 'Adwoa Kumi',
        owner_ghana_card: 'GHA-441289012-4',
        owner_customer_id: null,
      },
      {
        business_id: 'bus-002',
        legal_name: 'Kwame Tailoring Works',
        registration_no: 'BN-2021-54901',
        tin: null,
        sector: 'Apparel & Textiles',
        owner_name: 'Kwame Mensah',
        owner_ghana_card: 'GHA-519204811-7',
        owner_customer_id: 'cust-kwame',
      },
      {
        business_id: 'bus-003',
        legal_name: 'Ama Traders',
        registration_no: 'BN-2019-48213',
        tin: 'P0048129013',
        sector: 'General Commerce & Retail',
        owner_name: 'Ama Sarpong',
        owner_ghana_card: 'GHA-728391045-2',
        owner_customer_id: null,
      },
      {
        business_id: 'bus-004',
        legal_name: 'Serwaa Bakery',
        registration_no: 'BN-2020-12480',
        tin: 'P0073120498',
        sector: 'Food Production & Bakery',
        owner_name: 'Yaa Serwaa',
        owner_ghana_card: 'GHA-728391045-8',
        owner_customer_id: 'cust-yaa',
      },
      {
        business_id: 'bus-005',
        legal_name: 'Asante Poultry Farm',
        registration_no: 'BN-2017-20944',
        tin: 'P0033812940',
        sector: 'Livestock & Poultry',
        owner_name: 'Kofi Asante',
        owner_ghana_card: 'GHA-882104931-1',
        owner_customer_id: null,
      },
    ],
    applications: [
      {
        application_ref: 'MCB-0001',
        business_id: 'bus-001',
        product_type: 'SME Working Capital',
        requested_amount: 120000,
        purpose: 'Cold-chain storage unit and wholesale produce stock expansion',
        submitted_at: '2026-11-08T10:15:00.000Z',
        current_status: 'under_review',
        captured_by: 'usr-efua',
        assigned_officer: 'usr-efua',
        source: 'staff_entry',
        stated_yearly_sales: 580000,
        days_open: 6,
      },
      {
        application_ref: 'MCB-0002',
        business_id: 'bus-002',
        product_type: 'SME Equipment & Stock',
        requested_amount: 45000,
        purpose: 'Industrial sewing machines and school uniform fabric inventory',
        submitted_at: '2026-11-05T11:20:00.000Z',
        current_status: 'incomplete',
        captured_by: 'usr-efua',
        assigned_officer: 'usr-efua',
        source: 'staff_entry',
        stated_yearly_sales: 185000,
        days_open: 9,
      },
      {
        application_ref: 'MCB-0003',
        business_id: 'bus-003',
        product_type: 'SME Working Capital',
        requested_amount: 80000,
        purpose: 'Stock purchase and shop shelving equipment',
        submitted_at: '2026-10-31T09:30:00.000Z',
        current_status: 'pending_decision',
        captured_by: 'usr-efua',
        assigned_officer: 'usr-efua',
        source: 'staff_entry',
        stated_yearly_sales: 420000,
        days_open: 14,
      },
      {
        application_ref: 'MCB-0004',
        business_id: 'bus-004',
        product_type: 'SME Equipment & Stock',
        requested_amount: 100000,
        purpose: 'Commercial bakery deck oven and delivery van',
        submitted_at: '2026-11-02T14:00:00.000Z',
        current_status: 'incomplete',
        captured_by: 'cust-yaa',
        assigned_officer: 'usr-efua',
        source: 'customer_portal',
        stated_yearly_sales: 540000,
        days_open: 12,
      },
      {
        application_ref: 'MCB-0005',
        business_id: 'bus-005',
        product_type: 'SME Growth Facility',
        requested_amount: 250000,
        purpose: 'Automated layer housing upgrade and bulk feed silos',
        submitted_at: '2026-10-27T08:45:00.000Z',
        current_status: 'pending_decision',
        captured_by: 'usr-efua',
        assigned_officer: 'usr-nana',
        source: 'staff_entry',
        stated_yearly_sales: 860000,
        days_open: 18,
      },
    ],
    checklist_items: [
      {
        item_id: 'chk-1',
        application_type: 'SME Loan',
        description: 'Business registration certificate',
        required: true,
        version: 3,
        match_source: 'registration',
        approved: true,
      },
      {
        item_id: 'chk-2',
        application_type: 'SME Loan',
        description: 'Ghana Card of owner',
        required: true,
        version: 3,
        match_source: 'ghana_card',
        approved: true,
      },
      {
        item_id: 'chk-3',
        application_type: 'SME Loan',
        description: 'Tax ID (TIN)',
        required: true,
        version: 3,
        match_source: 'tin_or_reg',
        approved: true,
      },
      {
        item_id: 'chk-4',
        application_type: 'SME Loan',
        description: 'Bank statement (6 months)',
        required: true,
        version: 3,
        match_source: 'bank',
        approved: true,
      },
      {
        item_id: 'chk-5',
        application_type: 'SME Loan',
        description: 'Mobile money statement (6 months)',
        required: true,
        version: 3,
        match_source: 'mobile_money',
        approved: true,
      },
      {
        item_id: 'chk-6',
        application_type: 'SME Loan',
        description: 'Cash book (last 6 months)',
        required: true,
        version: 3,
        match_source: 'cash_book',
        approved: true,
      },
    ],
    checklist_results: [
      // MCB-0001: all complete
      { result_id: 'cr-101', application_ref: 'MCB-0001', item_id: 'chk-1', state: 'complete', checked_at: '2026-11-08T10:16:00.000Z', note: 'Verified certificate on file' },
      { result_id: 'cr-102', application_ref: 'MCB-0001', item_id: 'chk-2', state: 'complete', checked_at: '2026-11-08T10:16:00.000Z', note: 'Valid Ghana Card format' },
      { result_id: 'cr-103', application_ref: 'MCB-0001', item_id: 'chk-3', state: 'complete', checked_at: '2026-11-08T10:16:00.000Z', note: 'TIN on record' },
      { result_id: 'cr-104', application_ref: 'MCB-0001', item_id: 'chk-4', state: 'complete', checked_at: '2026-11-08T10:16:00.000Z', note: '6 months Apr-Sep bank statement' },
      { result_id: 'cr-105', application_ref: 'MCB-0001', item_id: 'chk-5', state: 'complete', checked_at: '2026-11-08T10:16:00.000Z', note: '6 months Apr-Sep MoMo statement' },
      { result_id: 'cr-106', application_ref: 'MCB-0001', item_id: 'chk-6', state: 'complete', checked_at: '2026-11-08T10:16:00.000Z', note: 'Cash book clear and legible' },

      // MCB-0002: Missing TIN & Bank statement, Unclear Cash book (Scene 4)
      { result_id: 'cr-201', application_ref: 'MCB-0002', item_id: 'chk-1', state: 'complete', checked_at: '2026-11-08T11:20:00.000Z', note: 'Registration certificate uploaded' },
      { result_id: 'cr-202', application_ref: 'MCB-0002', item_id: 'chk-2', state: 'complete', checked_at: '2026-11-08T11:20:00.000Z', note: 'Valid Ghana Card format' },
      { result_id: 'cr-203', application_ref: 'MCB-0002', item_id: 'chk-3', state: 'missing', checked_at: '2026-11-08T11:20:00.000Z', note: 'TIN not provided' },
      { result_id: 'cr-204', application_ref: 'MCB-0002', item_id: 'chk-4', state: 'missing', checked_at: '2026-11-08T11:20:00.000Z', note: 'Bank statement (6 months) not uploaded' },
      { result_id: 'cr-205', application_ref: 'MCB-0002', item_id: 'chk-5', state: 'complete', checked_at: '2026-11-08T11:20:00.000Z', note: 'Mobile money statement uploaded' },
      { result_id: 'cr-206', application_ref: 'MCB-0002', item_id: 'chk-6', state: 'unclear', checked_at: '2026-11-08T11:20:00.000Z', note: 'Scan blurred on pages 2-3' },

      // MCB-0003: Complete except cash book marked unclear due to August discrepancy
      { result_id: 'cr-301', application_ref: 'MCB-0003', item_id: 'chk-1', state: 'complete', checked_at: '2026-11-01T10:00:00.000Z', note: 'Registration certificate uploaded' },
      { result_id: 'cr-302', application_ref: 'MCB-0003', item_id: 'chk-2', state: 'complete', checked_at: '2026-11-01T10:00:00.000Z', note: 'Valid Ghana Card' },
      { result_id: 'cr-303', application_ref: 'MCB-0003', item_id: 'chk-3', state: 'complete', checked_at: '2026-11-01T10:00:00.000Z', note: 'TIN verified' },
      { result_id: 'cr-304', application_ref: 'MCB-0003', item_id: 'chk-4', state: 'complete', checked_at: '2026-11-01T10:00:00.000Z', note: 'Bank statement uploaded' },
      { result_id: 'cr-305', application_ref: 'MCB-0003', item_id: 'chk-5', state: 'complete', checked_at: '2026-11-01T10:00:00.000Z', note: 'MoMo statement uploaded' },
      { result_id: 'cr-306', application_ref: 'MCB-0003', item_id: 'chk-6', state: 'unclear', checked_at: '2026-11-01T10:00:00.000Z', note: 'August cash book differs from MoMo by GHS 6,200' },

      // MCB-0004: Serwaa Bakery (Scene C3/C4: Missing bank statement, Unclear cash book 2 pages)
      { result_id: 'cr-401', application_ref: 'MCB-0004', item_id: 'chk-1', state: 'complete', checked_at: '2026-11-02T14:01:00.000Z', note: 'Uploaded via customer portal' },
      { result_id: 'cr-402', application_ref: 'MCB-0004', item_id: 'chk-2', state: 'complete', checked_at: '2026-11-02T14:01:00.000Z', note: 'Valid Ghana Card' },
      { result_id: 'cr-403', application_ref: 'MCB-0004', item_id: 'chk-3', state: 'complete', checked_at: '2026-11-02T14:01:00.000Z', note: 'TIN on record' },
      { result_id: 'cr-404', application_ref: 'MCB-0004', item_id: 'chk-4', state: 'missing', checked_at: '2026-11-02T14:01:00.000Z', note: 'Bank statement for the last 6 months not yet uploaded' },
      { result_id: 'cr-405', application_ref: 'MCB-0004', item_id: 'chk-5', state: 'complete', checked_at: '2026-11-02T14:01:00.000Z', note: 'MoMo statement 6 months added' },
      { result_id: 'cr-406', application_ref: 'MCB-0004', item_id: 'chk-6', state: 'unclear', checked_at: '2026-11-02T14:01:00.000Z', note: 'A clearer copy of cash book pages 3 and 4 needed' },

      // MCB-0005: All complete
      { result_id: 'cr-501', application_ref: 'MCB-0005', item_id: 'chk-1', state: 'complete', checked_at: '2026-10-28T09:00:00.000Z', note: 'Verified' },
      { result_id: 'cr-502', application_ref: 'MCB-0005', item_id: 'chk-2', state: 'complete', checked_at: '2026-10-28T09:00:00.000Z', note: 'Verified' },
      { result_id: 'cr-503', application_ref: 'MCB-0005', item_id: 'chk-3', state: 'complete', checked_at: '2026-10-28T09:00:00.000Z', note: 'Verified' },
      { result_id: 'cr-504', application_ref: 'MCB-0005', item_id: 'chk-4', state: 'complete', checked_at: '2026-10-28T09:00:00.000Z', note: 'Verified' },
      { result_id: 'cr-505', application_ref: 'MCB-0005', item_id: 'chk-5', state: 'complete', checked_at: '2026-10-28T09:00:00.000Z', note: 'Verified' },
      { result_id: 'cr-506', application_ref: 'MCB-0005', item_id: 'chk-6', state: 'complete', checked_at: '2026-10-28T09:00:00.000Z', note: 'Verified' },
    ],
    documents: [
      { document_id: 'doc-001-reg', application_ref: 'MCB-0001', doc_type: 'Business registration certificate', source: 'registration', file_path: 'adwoa_reg_cert.pdf', file_size_mb: 1.4, file_ext: 'pdf', uploaded_by: 'usr-efua', uploaded_at: '2026-11-08T10:12:00.000Z' },
      { document_id: 'doc-001-bank', application_ref: 'MCB-0001', doc_type: 'Bank statement Apr-Sep', source: 'bank', file_path: 'adwoa_bank_6m.pdf', file_size_mb: 2.8, file_ext: 'pdf', uploaded_by: 'usr-efua', uploaded_at: '2026-11-08T10:13:00.000Z' },
      { document_id: 'doc-001-momo', application_ref: 'MCB-0001', doc_type: 'Mobile money statement Apr-Sep', source: 'mobile_money', file_path: 'adwoa_momo_6m.csv', file_size_mb: 0.4, file_ext: 'csv', uploaded_by: 'usr-efua', uploaded_at: '2026-11-08T10:14:00.000Z' },
      { document_id: 'doc-001-cash', application_ref: 'MCB-0001', doc_type: 'Cash book Apr-Sep', source: 'cash_book', file_path: 'adwoa_cashbook.pdf', file_size_mb: 3.1, file_ext: 'pdf', uploaded_by: 'usr-efua', uploaded_at: '2026-11-08T10:15:00.000Z' },

      { document_id: 'doc-002-reg', application_ref: 'MCB-0002', doc_type: 'Business registration certificate', source: 'registration', file_path: 'kwame_reg_cert.pdf', file_size_mb: 1.1, file_ext: 'pdf', uploaded_by: 'usr-efua', uploaded_at: '2026-11-05T11:15:00.000Z' },
      { document_id: 'doc-002-momo', application_ref: 'MCB-0002', doc_type: 'Mobile money statement Apr-Sep', source: 'mobile_money', file_path: 'kwame_momo_6m.csv', file_size_mb: 0.3, file_ext: 'csv', uploaded_by: 'usr-efua', uploaded_at: '2026-11-05T11:18:00.000Z' },
      { document_id: 'doc-002-cash', application_ref: 'MCB-0002', doc_type: 'Cash book scans', source: 'cash_book', file_path: 'kwame_cashbook_scan.jpg', file_size_mb: 4.2, file_ext: 'jpg', uploaded_by: 'usr-efua', uploaded_at: '2026-11-05T11:19:00.000Z', unclear_note: 'Scan blurred on pages 2-3' },

      { document_id: 'doc-003-reg', application_ref: 'MCB-0003', doc_type: 'Business registration certificate', source: 'registration', file_path: 'ama_traders_reg.pdf', file_size_mb: 1.6, file_ext: 'pdf', uploaded_by: 'usr-efua', uploaded_at: '2026-10-31T09:20:00.000Z' },
      { document_id: 'doc-003-bank', application_ref: 'MCB-0003', doc_type: 'Bank statement Jun-Sep', source: 'bank', file_path: 'ama_bank_jun_sep.pdf', file_size_mb: 2.3, file_ext: 'pdf', uploaded_by: 'usr-efua', uploaded_at: '2026-10-31T09:22:00.000Z' },
      { document_id: 'doc-003-momo', application_ref: 'MCB-0003', doc_type: 'Mobile money statement Jun-Sep', source: 'mobile_money', file_path: 'ama_momo_jun_sep.csv', file_size_mb: 0.5, file_ext: 'csv', uploaded_by: 'usr-efua', uploaded_at: '2026-10-31T09:24:00.000Z' },
      { document_id: 'doc-003-cash', application_ref: 'MCB-0003', doc_type: 'Cash book Jun-Sep', source: 'cash_book', file_path: 'ama_cashbook_scan.pdf', file_size_mb: 3.4, file_ext: 'pdf', uploaded_by: 'usr-efua', uploaded_at: '2026-10-31T09:26:00.000Z', unclear_note: 'August cash book differs from MoMo by GHS 6,200' },

      { document_id: 'doc-004-reg', application_ref: 'MCB-0004', doc_type: 'Business registration certificate', source: 'registration', file_path: 'serwaa_bakery_reg.pdf', file_size_mb: 1.2, file_ext: 'pdf', uploaded_by: 'cust-yaa', uploaded_at: '2026-11-02T13:50:00.000Z' },
      { document_id: 'doc-004-momo', application_ref: 'MCB-0004', doc_type: 'Mobile money statement 6m', source: 'mobile_money', file_path: 'serwaa_momo_6m.png', file_size_mb: 2.1, file_ext: 'png', uploaded_by: 'cust-yaa', uploaded_at: '2026-11-02T13:52:00.000Z' },
      { document_id: 'doc-004-cash', application_ref: 'MCB-0004', doc_type: 'Cash book pages 1-4', source: 'cash_book', file_path: 'serwaa_cashbook.jpg', file_size_mb: 3.9, file_ext: 'jpg', uploaded_by: 'cust-yaa', uploaded_at: '2026-11-02T13:55:00.000Z', unclear_note: '2 pages (pages 3 and 4) cannot be read clearly' },

      { document_id: 'doc-005-reg', application_ref: 'MCB-0005', doc_type: 'Business registration certificate', source: 'registration', file_path: 'asante_poultry_reg.pdf', file_size_mb: 1.5, file_ext: 'pdf', uploaded_by: 'usr-efua', uploaded_at: '2026-10-27T08:40:00.000Z' },
      { document_id: 'doc-005-bank', application_ref: 'MCB-0005', doc_type: 'Bank statement Apr-Sep', source: 'bank', file_path: 'asante_bank_6m.pdf', file_size_mb: 2.9, file_ext: 'pdf', uploaded_by: 'usr-efua', uploaded_at: '2026-10-27T08:42:00.000Z' },
      { document_id: 'doc-005-momo', application_ref: 'MCB-0005', doc_type: 'Mobile money statement Apr-Sep', source: 'mobile_money', file_path: 'asante_momo_6m.csv', file_size_mb: 0.6, file_ext: 'csv', uploaded_by: 'usr-efua', uploaded_at: '2026-10-27T08:44:00.000Z' },
    ],
    transactions: txns,
    cashflow_summaries: cashflowSummaries,
    indicator_rules: [
      {
        rule_id: 'rule-1',
        indicator_type: 'expense_ratio',
        title: 'Expenses high relative to income',
        parameter: 'max_outflow_inflow_ratio',
        value: 0.90,
        unit: 'ratio',
        version: 2,
        approved_by: 'usr-abena',
      },
      {
        rule_id: 'rule-2',
        indicator_type: 'income_decline',
        title: 'Declining income across consecutive months',
        parameter: 'consecutive_decline_months',
        value: 3,
        unit: 'months',
        version: 2,
        approved_by: 'usr-abena',
      },
      {
        rule_id: 'rule-3',
        indicator_type: 'debt_commitments',
        title: 'Existing debt commitments (bureau check)',
        parameter: 'max_active_facilities_without_review',
        value: 0,
        unit: 'facilities',
        version: 1,
        approved_by: 'usr-abena',
      },
      {
        rule_id: 'rule-4',
        indicator_type: 'data_gaps',
        title: 'Missing or inconsistent financial information',
        parameter: 'cross_source_discrepancy_ghs',
        value: 1000,
        unit: 'GHS',
        version: 2,
        approved_by: 'usr-abena',
      },
      {
        rule_id: 'rule-5',
        indicator_type: 'pattern_change',
        title: 'Stated annual sales variance above threshold',
        parameter: 'max_sales_variance_pct',
        value: 10,
        unit: '%',
        version: 1,
        approved_by: 'usr-abena',
      },
    ],
    risk_indicators: [
      // Exact 4 cards from Scene 7 for MCB-0003 Ama Traders
      {
        indicator_id: 'ind-301',
        application_ref: 'MCB-0003',
        rule_id: 'rule-1',
        indicator_type: 'expense_ratio',
        title: 'Expenses high relative to income',
        measured_value: 0.99,
        measured_display: 'Outflows / inflows = 0.96',
        supporting_info: txns
          .filter((t) => t.application_ref === 'MCB-0003')
          .slice(0, 14)
          .map((t) => t.transaction_id),
        evidence_summary: '16 transactions Jun-Sep',
        raised_at: '2026-11-12T10:15:00.000Z',
        review_state: 'open',
        reviewed_by: null,
      },
      {
        indicator_id: 'ind-302',
        application_ref: 'MCB-0003',
        rule_id: 'rule-2',
        indicator_type: 'income_decline',
        title: 'Declining income',
        measured_value: 3,
        measured_display: 'Inflows down 3 months in a row',
        supporting_info: ['sum-MCB-0003-1', 'sum-MCB-0003-2', 'sum-MCB-0003-3', 'sum-MCB-0003-4'],
        evidence_summary: '4 monthly totals (Jun GHS 31,400 -> Sep GHS 24,500)',
        raised_at: '2026-11-12T10:15:00.000Z',
        review_state: 'open',
        reviewed_by: null,
      },
      {
        indicator_id: 'ind-303',
        application_ref: 'MCB-0003',
        rule_id: 'rule-3',
        indicator_type: 'debt_commitments',
        title: 'Existing debt commitments',
        measured_value: 1,
        measured_display: '1 facility found (simulated bureau)',
        supporting_info: ['ext-bureau-003'],
        evidence_summary: 'Source: bureau sample data (labelled Unverified)',
        raised_at: '2026-11-12T10:16:00.000Z',
        review_state: 'open',
        reviewed_by: null,
        is_simulated_unverified: true,
      },
      {
        indicator_id: 'ind-304',
        application_ref: 'MCB-0003',
        rule_id: 'rule-4',
        indicator_type: 'data_gaps',
        title: 'Missing or inconsistent information',
        measured_value: 6200,
        measured_display: '2 unresolved flags (GHS 6,200 Aug variance)',
        supporting_info: ['doc-003-cash', 'doc-003-momo'],
        evidence_summary: 'Aug cash book vs mobile money totals disagree by GHS 6,200',
        raised_at: '2026-11-12T10:16:00.000Z',
        review_state: 'open',
        reviewed_by: null,
      },
      // MCB-0005 Asante Poultry Farm indicator
      {
        indicator_id: 'ind-501',
        application_ref: 'MCB-0005',
        rule_id: 'rule-3',
        indicator_type: 'debt_commitments',
        title: 'Existing debt commitments',
        measured_value: 1,
        measured_display: '1 active equipment lease (simulated bureau)',
        supporting_info: ['ext-bureau-005'],
        evidence_summary: 'Source: simulated credit bureau response',
        raised_at: '2026-11-10T11:00:00.000Z',
        review_state: 'open',
        reviewed_by: null,
        is_simulated_unverified: true,
      },
    ],
    decisions: [],
    override_records: [],
    notifications: [
      {
        notification_id: 'notif-001',
        application_ref: 'MCB-0002',
        recipient_type: 'applicant',
        message_type: 'missing_items_reminder',
        items_summary: 'Items: TIN, bank statement, clearer cash book pages',
        sent_by: 'E. Boateng',
        sent_at: '2026-11-12T09:14:00.000Z',
        delivery_state: 'simulated',
      },
    ],
    external_requests: [
      {
        request_id: 'ext-core-001',
        application_ref: 'MCB-0001',
        target: 'core_banking',
        requested_at: '2026-11-08T10:20:00.000Z',
        response_state: 'ok',
        simulated: true,
        payload: {
          account_holder: 'Adwoa Fresh Foods',
          account_tenure_months: 42,
          average_monthly_balance_ghs: 38400,
          existing_meridian_loans: 0,
        },
      },
      {
        request_id: 'ext-bureau-003',
        application_ref: 'MCB-0003',
        target: 'credit_bureau',
        requested_at: '2026-11-12T10:15:30.000Z',
        response_state: 'ok',
        simulated: true,
        payload: {
          subject_reg: 'BN-2019-48213',
          active_facilities: 1,
          facility_note: 'Microfinance working capital facility GHS 18,000 (reported settled, awaiting letter)',
          data_reliability: 'unverified (simulated)',
        },
      },
      {
        request_id: 'ext-bureau-005',
        application_ref: 'MCB-0005',
        target: 'credit_bureau',
        requested_at: '2026-11-10T10:55:00.000Z',
        response_state: 'ok',
        simulated: true,
        payload: {
          subject_reg: 'BN-2017-20944',
          active_facilities: 1,
          facility_note: 'Feed supplier trade credit facility GHS 35,000 (performing)',
          data_reliability: 'unverified (simulated)',
        },
      },
    ],
    status_history: [
      { history_id: 'sh-101', application_ref: 'MCB-0001', from_status: null, to_status: 'submitted', changed_by: 'usr-efua', changed_by_label: 'E. Boateng', changed_at: '2026-11-08T10:15:00.000Z', note: 'Application captured at branch' },
      { history_id: 'sh-102', application_ref: 'MCB-0001', from_status: 'submitted', to_status: 'under_review', changed_by: 'system', changed_by_label: 'System', changed_at: '2026-11-08T10:16:00.000Z', note: 'All 6 required checklist items complete' },

      { history_id: 'sh-201', application_ref: 'MCB-0002', from_status: null, to_status: 'submitted', changed_by: 'usr-efua', changed_by_label: 'E. Boateng', changed_at: '2026-11-08T11:20:00.000Z', note: 'Application submitted' },
      { history_id: 'sh-202', application_ref: 'MCB-0002', from_status: 'submitted', to_status: 'incomplete', changed_by: 'system', changed_by_label: 'System', changed_at: '2026-11-08T11:20:05.000Z', note: 'Missing: Tax ID (TIN), Bank statement (6 months). Unclear: Cash book (last 6 months)' },

      { history_id: 'sh-301', application_ref: 'MCB-0003', from_status: null, to_status: 'submitted', changed_by: 'usr-efua', changed_by_label: 'E. Boateng', changed_at: '2026-10-31T09:30:00.000Z', note: 'Application entered by officer' },
      { history_id: 'sh-302', application_ref: 'MCB-0003', from_status: 'submitted', to_status: 'under_review', changed_by: 'system', changed_by_label: 'System', changed_at: '2026-11-01T10:00:00.000Z', note: 'Documents logged; August discrepancy flagged for review' },
      { history_id: 'sh-303', application_ref: 'MCB-0003', from_status: 'under_review', to_status: 'financial_assessment', changed_by: 'usr-efua', changed_by_label: 'E. Boateng', changed_at: '2026-11-04T15:10:00.000Z', note: 'Cash flow summary generated' },
      { history_id: 'sh-304', application_ref: 'MCB-0003', from_status: 'financial_assessment', to_status: 'risk_review', changed_by: 'usr-efua', changed_by_label: 'E. Boateng', changed_at: '2026-11-12T10:16:00.000Z', note: 'Risk indicators computed with evidence' },
      { history_id: 'sh-305', application_ref: 'MCB-0003', from_status: 'risk_review', to_status: 'pending_decision', changed_by: 'usr-efua', changed_by_label: 'E. Boateng', changed_at: '2026-11-12T16:40:00.000Z', note: 'Ready for credit decision' },

      { history_id: 'sh-401', application_ref: 'MCB-0004', from_status: null, to_status: 'submitted', changed_by: 'cust-yaa', changed_by_label: 'Yaa Serwaa (Customer)', changed_at: '2026-11-02T14:00:00.000Z', note: 'Submitted online through Customer Portal' },
      { history_id: 'sh-402', application_ref: 'MCB-0004', from_status: 'submitted', to_status: 'incomplete', changed_by: 'system', changed_by_label: 'System', changed_at: '2026-11-02T14:01:00.000Z', note: 'Bank statement missing; Cash book pages 3 & 4 unclear' },

      { history_id: 'sh-501', application_ref: 'MCB-0005', from_status: null, to_status: 'submitted', changed_by: 'usr-efua', changed_by_label: 'E. Boateng', changed_at: '2026-10-27T08:45:00.000Z', note: 'Entered by officer' },
      { history_id: 'sh-502', application_ref: 'MCB-0005', from_status: 'submitted', to_status: 'pending_decision', changed_by: 'usr-efua', changed_by_label: 'E. Boateng', changed_at: '2026-11-10T11:30:00.000Z', note: 'Escalated to SME Credit Manager (amount exceeds GHS 150,000)' },
    ],
    audit_events: [
      {
        event_id: 1,
        entity_type: 'application',
        entity_id: 'MCB-0001',
        action: 'Created',
        old_value: null,
        new_value: { requested_amount: 120000, status: 'under_review' },
        user_id: 'usr-efua',
        user_label: 'E. Boateng',
        event_time: '2026-11-08T10:15:00.000Z',
        detail: 'Created MCB-0001 Adwoa Fresh Foods (GHS 120,000)',
        is_technical: false,
      },
      {
        event_id: 2,
        entity_type: 'application',
        entity_id: 'MCB-0002',
        action: 'Completeness check',
        old_value: { status: 'submitted' },
        new_value: { status: 'incomplete', missing: 2, unclear: 1 },
        user_id: 'system',
        user_label: 'System',
        event_time: '2026-11-08T11:20:05.000Z',
        detail: 'Marked incomplete (TIN missing, Bank statement missing, Cash book unclear). Not rejected.',
        is_technical: false,
      },
      {
        event_id: 3,
        entity_type: 'notification',
        entity_id: 'MCB-0002',
        action: 'Reminder sent',
        old_value: null,
        new_value: { delivery_state: 'simulated', items: ['TIN', 'Bank statement'] },
        user_id: 'usr-efua',
        user_label: 'E. Boateng',
        event_time: '2026-11-12T09:14:00.000Z',
        detail: 'Simulated reminder sent to Kwame Tailoring Works',
        is_technical: false,
      },
      {
        event_id: 4,
        entity_type: 'external_request',
        entity_id: 'MCB-0003',
        action: 'External lookup',
        old_value: null,
        new_value: { target: 'credit_bureau', simulated: true, active_facilities: 1 },
        user_id: 'usr-efua',
        user_label: 'E. Boateng',
        event_time: '2026-11-12T10:15:30.000Z',
        detail: 'Simulated credit bureau check returned 1 facility (labelled Unverified)',
        is_technical: false,
      },
      {
        event_id: 5,
        entity_type: 'application',
        entity_id: 'MCB-0003',
        action: 'Access refused',
        old_value: null,
        new_value: { attempted_route: 'application_detail', target_ref: 'MCB-0003' },
        user_id: 'usr-kwesi',
        user_label: 'K. Admin',
        event_time: '2026-11-14T15:03:00.000Z',
        detail: 'IT Administrator tried to open applicant data MCB-0003 (no permission)',
        is_technical: true,
      },
      {
        event_id: 6,
        entity_type: 'app_user',
        entity_id: 'usr-efua',
        action: 'Role verified',
        old_value: null,
        new_value: { role: 'credit_officer', active: true },
        user_id: 'usr-kwesi',
        user_label: 'K. Admin',
        event_time: '2026-11-14T08:10:00.000Z',
        detail: 'Verified Credit Officer account configuration',
        is_technical: true,
      },
    ],
    customer_messages: [
      {
        message_id: 'msg-401',
        application_ref: 'MCB-0004',
        direction: 'to_customer',
        sender_label: 'Meridian credit team',
        stage_label: 'Incomplete, awaiting information',
        body: 'We received your application MCB-0004. Two items need attention: (1) Bank statement for the last 6 months, and (2) A clearer copy of cash book pages 3 and 4. Your application has not been rejected.',
        created_at: '2026-11-02T14:01:00.000Z',
        read_at: '2026-11-02T16:10:00.000Z',
      },
      {
        message_id: 'msg-201',
        application_ref: 'MCB-0002',
        direction: 'to_customer',
        sender_label: 'E. Boateng (Credit Officer)',
        stage_label: 'Incomplete, awaiting information',
        body: 'Reminder: Please provide your Tax ID (TIN) and 6-month bank statement, plus a clearer copy of your cash book pages.',
        created_at: '2026-11-12T09:14:00.000Z',
        read_at: null,
      },
    ],
  };
}
