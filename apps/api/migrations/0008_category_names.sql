-- 0008_category_names.sql
-- Seller categories take the discover tabs' names (PRD F-04): "Art & Paintings"
-- and "Handmade Decor". Safe to re-run: a renamed array has nothing left to replace.

update storefronts
   set categories = array_replace(
                      array_replace(categories, 'Paintings & Canvas', 'Art & Paintings'),
                      'Handcrafted Objects', 'Handmade Decor'),
       updated_at = now()
 where categories && array['Paintings & Canvas', 'Handcrafted Objects'];
