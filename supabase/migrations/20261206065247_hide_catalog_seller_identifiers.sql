-- The deployed client now uses the owner-only listing RPC. Hide seller UUIDs.
revoke select(seller_id) on public.add_cars_listings from authenticated;
notify pgrst,'reload schema';
