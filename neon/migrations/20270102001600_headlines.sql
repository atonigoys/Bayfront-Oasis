-- Headlines, January 2027: plainer headlines and supporting lines for the public website.
--
-- Each line of text is replaced only where it still holds the wording from the December 2026
-- brand copy. Anything the business has rewritten in Dashboard > Website since then is left
-- as it is. Safe to run more than once.
--
-- Words between asterisks in a heading are shown in gold on the website.

create or replace function pg_temp.swap_copy(p_key text, p_field text, p_old text, p_new text)
returns void
language sql
as $$
  update public.site_content
     set content = jsonb_set(content, array[p_field], to_jsonb(p_new))
   where key = p_key
     and content ->> p_field = p_old;
$$;

-- Home: the opening
select pg_temp.swap_copy('home_hero', 'tagline',
  'Every Moment Deserves a *Beautiful Setting.*',
  'Eat, drink and celebrate *by the bay.*');
select pg_temp.swap_copy('home_hero', 'description',
  'Where exceptional dining meets unforgettable celebrations by the bay.',
  'A beachside resto bar and events place in Cataingan, Masbate.');

-- Home: the introduction
select pg_temp.swap_copy('home_intro', 'heading',
  'Right on the water, *made for gathering.*',
  'Tables on the sand, *the bay in front of you.*');
select pg_temp.swap_copy('home_intro', 'body',
  'Bayfront Oasis is an events place and resto bar on the bay in Cataingan. Come for a long lunch or a drink at sunset, or bring everyone together for the day you have been planning.',
  'Bayfront Oasis is a resto bar and events place in Cataingan, Masbate. Come for lunch or sunset drinks, or hold your next celebration here.');

-- About
select pg_temp.swap_copy('about', 'heading',
  'More Than a Destination. *A Place to Belong.*',
  'A warm welcome, *right on the bay.*');

-- Events
select pg_temp.swap_copy('events_intro', 'heading',
  'Celebrate Life''s *Beautiful Moments.*',
  'Your celebration, *beside the bay.*');
select pg_temp.swap_copy('events_intro', 'body',
  'From intimate gatherings to grand celebrations, make every occasion extraordinary at Bayfront Oasis. Choose your occasion below, then send an inquiry and our team will tell you what is available on your date.',
  'Weddings, birthdays, reunions and company events. Choose your occasion and send us your date, and we''ll tell you what''s available.');

-- Dining (the home page's dining section shows the same heading and line)
select pg_temp.swap_copy('dining_intro', 'heading',
  'Savor the Moment. *Stay for the View.*',
  'Good food, *with the bay beside you.*');
select pg_temp.swap_copy('dining_intro', 'body',
  'Good food, a cold drink and the bay beside your table. Come with family, with friends, or with the one person you most want to share it with.',
  'Bring the family, meet friends for a cold drink, or book a table for two at sunset.');

-- Gallery (the home page's gallery section shows the same heading and line)
select pg_temp.swap_copy('gallery_intro', 'heading',
  'A Glimpse of the *Bayfront Experience.*',
  'See the place *for yourself.*');
select pg_temp.swap_copy('gallery_intro', 'body',
  'Every corner has a story. Every moment becomes a memory.',
  'The beach, the tables and the view across the bay.');
