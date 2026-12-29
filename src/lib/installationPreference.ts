export function installationPreference(original: string | null, contract: {status: string; date: string | null; variant: string | null} | null, availableOn?: string | null) {
 const signed=contract?.status==='Signed';
 const date=signed ? contract.date : original?.slice(0,10) || null;
 const earliest=contract?.variant==='march_2027' ? (availableOn && availableOn>'2027-03-21' ? availableOn : '2027-03-21') : availableOn;
 return {date,source:signed?'signed':'reservation',conflict:!!(signed && date && earliest && date<earliest),earliest};
}
