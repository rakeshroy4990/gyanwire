// Reference comparators, not a market-cap or performance ranking. Used when
// the saved market universe is sparse; numerical ratings always require data.
const GROUPS = [
  ['Private banks', 'bank', 'HDFCBANK ICICIBANK KOTAKBANK AXISBANK INDUSINDBK IDFCFIRSTB YESBANK FEDERALBNK KTKBANK RBLBANK BANDHANBNK'],
  ['Public sector banks', 'bank', 'SBIN BANKBARODA PNB CANBK UNIONBANK BANKINDIA INDIANB UCOBANK'],
  ['Housing finance', 'nbfc', 'LICHSGFIN PNBHOUSING AAVAS HOMEFIRST APTUS CANFINHOME'],
  ['Life insurance', 'insurer', 'LICI HDFCLIFE SBILIFE ICICIPRULI'],
  ['Market infrastructure and financial data services', 'market_services', 'CAMS KFINTECH CDSL NSDL BSE NSE CRISIL ICRA CARERATING'],
  ['IT services and software', 'it_software', 'TCS INFY HCLTECH WIPRO TECHM LTIM PERSISTENT COFORGE MPHASIS KPITTECH LTTS TATAELXSI'],
  ['Industrial machinery and electrical equipment', 'order_driven', 'THERMAX CUMMINSIND CGPOWER ABB SIEMENS ELECON BHEL TRIVENI'],
  ['Defence equipment', 'order_driven', 'HAL BEL BDL MAZDOCK COCHINSHIP GRSE'],
  ['Engineering and construction', 'order_driven', 'LT AFCONS KEC KPIL NCC ITDCEM'],
  ['Agrochemicals', 'general', 'SHARDACROP UPL PIIND RALLIS DHANUKA INSECTICID ASTEC BAYER'],
  ['Pharmaceuticals', 'general', 'NATCOPHARM SUNPHARMA DRREDDY CIPLA LUPIN AUROPHARMA ZYDUSLIFE'],
  ['Hotels', 'asset_heavy_services', 'ADVANIHOTR INDHOTEL EIH LEMONTREE CHALET SAMHI'],
  ['Automotive batteries', 'general', 'ARE&M EXIDEIND HBLENGINE'],
  ['Commercial vehicles and buses', 'general', 'OLECTRA ASHOKLEY JBMA'],
  ['Steel tubes and pipes', 'general', 'MAHSEAMLES RATNAMANI APLAPOLLO WELCORP JINDALSAW'],
  ['Telecom software and messaging', 'it_software', 'TANLA ROUTE'],
  ['Hospitals', 'asset_heavy_services', 'KIMS APOLLOHOSP MAXHEALTH FORTIS MEDANTA NH'],
];

const INDUSTRY_GROUPS = [
  [/^banks?\b/i, 'Banks'],
  [/^mortgage finance$|^housing finance$/i, 'Housing finance'],
  [/^insurance - life$/i, 'Life insurance'],
  [/^financial data (&|and) stock exchanges$/i, 'Market infrastructure and financial data services'],
  [/^information technology services$|^it services( & consulting)?$/i, 'IT services and software'],
  [/^agricultural inputs$|^fertilizers & agro chemicals$/i, 'Agrochemicals'],
  [/^drug manufacturers\b|^pharmaceuticals$/i, 'Pharmaceuticals'],
  [/^lodging$|^hotels?$/i, 'Hotels'],
  [/^aerospace (&|and) defense$/i, 'Defence equipment'],
  [/^engineering (&|and) construction$/i, 'Engineering and construction'],
  [/^medical care facilities$|^hospitals$/i, 'Hospitals'],
];

export function referencePeerGroup(symbol, stock = null) {
  const key = String(symbol || '').trim().toUpperCase();
  let group = GROUPS.find(([, , members]) => members.split(' ').includes(key));
  if (!group) {
    const industry = String(stock?.fundamentals?.industry || stock?.industry || '').trim();
    const match = INDUSTRY_GROUPS.find(([pattern]) => pattern.test(industry));
    if (match?.[1] === 'Banks') {
      group = ['Banks', 'bank', 'HDFCBANK ICICIBANK SBIN KOTAKBANK AXISBANK'];
    } else if (match) {
      group = GROUPS.find(([name]) => name === match[1]);
    }
  }
  if (!group) return null;
  const [sector, businessType, members] = group;
  return { sector, businessType, symbols: members.split(' ').filter(member => member !== key) };
}
