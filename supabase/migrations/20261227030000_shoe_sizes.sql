-- Zip-Up, Shoes and Slippers. Products in a number_sizes category need a number for every size.
alter table public.categories add column number_sizes boolean not null default false;

insert into public.categories (name, slug, sort_order) values ('Zip-Up', 'zip-up', 0), ('Slippers', 'slippers', 0);
update public.categories set name = 'Shoes', slug = 'shoes' where slug = 'footwear';
update public.categories set number_sizes = true where slug in ('shoes', 'slippers');
update public.categories c set sort_order = o.position
from (values ('hoodies', 1), ('zip-up', 2), ('t-shirts', 3), ('jerseys', 4), ('shoes', 5), ('slippers', 6), ('glasses', 7),
             ('jewelry', 8), ('jackets', 9), ('trousers', 10), ('accessories', 11)) as o (slug, position)
where c.slug = o.slug;

update public.products set category_id = (select id from public.categories where slug = 'zip-up')
where slug = 'fantasizin-zip-hoodie';
