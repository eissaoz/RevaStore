// Synthetic fixtures, deliberately not identity-provider accounts or live stores.
export const developmentSeller = { id: '00000000-0000-4000-8000-000000000001', displayName: 'REVA Development Seller' }
export const developmentStore = {
  id: '00000000-0000-4000-8000-000000000002', ownerId: developmentSeller.id,
  handle: 'reva-development', name: 'REVA Development Store', bio: 'Development fixtures only.', status: 'draft', currency: 'KES',
}
export const developmentProducts = [
  { id: '00000000-0000-4000-8000-000000000003', storeId: developmentStore.id, name: 'Development Hoodie', category: 'Streetwear', priceMinor: 350000, currency: 'KES', status: 'draft' },
  { id: '00000000-0000-4000-8000-000000000004', storeId: developmentStore.id, name: 'Development Tote', category: 'Accessories', priceMinor: 120000, currency: 'KES', status: 'draft' },
]
