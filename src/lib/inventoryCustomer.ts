import type {RentalWorkspace} from './rentalModel';

// Sale buyers are display identities, not active rental assignments.
export function inventoryCustomerName(row:{id:string;status:string;current_customer:string|null}, state:RentalWorkspace|null):string {
 const sale=state?.lifecycle?.sales.find(s=>s.asset_id===row.id);
 if(sale) return state?.customers.find(c=>c.id===sale.customer_id)?.name || row.current_customer || 'Buyer unknown';
 return row.current_customer || (row.status==='Sold'?'Buyer unknown':'');
}
