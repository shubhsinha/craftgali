-- 0009_shop_location.sql
-- Where a shop hands over, as a point, for distance and postal-code search.
-- The pincode is the seller's own and is never shown to buyers; lat/lng are the
-- pincode's centroid (or the city centre until a pincode is given), so the most
-- precision any distance can imply is a postal area. Buyers still see only the
-- neighbourhood and city.

alter table storefronts add column if not exists pincode text check (pincode ~ '^[1-9][0-9]{5}$');
alter table storefronts add column if not exists lat double precision;
alter table storefronts add column if not exists lng double precision;

-- Existing shops start at their city's centre (from packages/shared/src/cities.ts).
update storefronts s
   set lat = c.lat, lng = c.lng
  from (values
  ('mumbai', 19.08, 72.88),
  ('delhi', 28.61, 77.21),
  ('bengaluru', 12.97, 77.59),
  ('hyderabad', 17.39, 78.49),
  ('ahmedabad', 23.02, 72.57),
  ('chennai', 13.08, 80.27),
  ('kolkata', 22.57, 88.36),
  ('pune', 18.52, 73.86),
  ('jaipur', 26.91, 75.79),
  ('lucknow', 26.85, 80.95),
  ('kochi', 9.93, 76.27),
  ('chandigarh', 30.73, 76.78),
  ('agra', 27.18, 78.01),
  ('amritsar', 31.63, 74.87),
  ('aurangabad', 19.88, 75.34),
  ('bhagalpur', 25.24, 86.99),
  ('bhopal', 23.26, 77.41),
  ('bhubaneswar', 20.3, 85.82),
  ('bhuj', 23.24, 69.67),
  ('coimbatore', 11.02, 76.96),
  ('dehradun', 30.32, 78.03),
  ('goa', 15.49, 73.83),
  ('guwahati', 26.14, 91.74),
  ('gwalior', 26.22, 78.18),
  ('indore', 22.72, 75.86),
  ('jaisalmer', 26.92, 70.91),
  ('jodhpur', 26.24, 73.02),
  ('kanpur', 26.45, 80.33),
  ('madurai', 9.93, 78.12),
  ('mysuru', 12.3, 76.64),
  ('nagpur', 21.15, 79.09),
  ('nashik', 20.01, 73.79),
  ('patna', 25.59, 85.14),
  ('raipur', 21.25, 81.63),
  ('rajkot', 22.3, 70.8),
  ('ranchi', 23.34, 85.31),
  ('shillong', 25.58, 91.89),
  ('srinagar', 34.08, 74.8),
  ('surat', 21.17, 72.83),
  ('thiruvananthapuram', 8.52, 76.94),
  ('udaipur', 24.58, 73.71),
  ('vadodara', 22.31, 73.18),
  ('varanasi', 25.32, 82.97),
  ('vijayawada', 16.51, 80.65),
  ('visakhapatnam', 17.69, 83.22)
       ) as c (slug, lat, lng)
 where s.city_slug = c.slug and s.lat is null;
