-- Brand copy, December 2026: the new headlines and supporting text for the public website.
--
-- Each line of text is replaced only where it still holds the wording the site was first
-- set up with. Anything the business has already rewritten in Dashboard > Website is left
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
  'Where Memorable Moments Meet Exceptional Hospitality.',
  'Every Moment Deserves a *Beautiful Setting.*');
select pg_temp.swap_copy('home_hero', 'description',
  'Experience exceptional dining, meaningful celebrations, and unforgettable gatherings at Bayfront-Oasis Events Place & Resto Bar.',
  'Where exceptional dining meets unforgettable celebrations by the bay.');
select pg_temp.swap_copy('home_hero', 'primary_label', 'Explore Our Venue', 'Discover Bayfront Oasis');

-- Home: the introduction
select pg_temp.swap_copy('home_intro', 'heading',
  'A place by the bay for the table you share and the days you celebrate.',
  'Right on the water, *made for gathering.*');
select pg_temp.swap_copy('home_intro', 'body',
  'Bayfront Oasis is an events place and resto bar on the waterfront. Come for a meal and stay for the sunset, or let us host the occasion you have been planning.',
  'Bayfront Oasis is an events place and resto bar on the bay in Cataingan. Come for a long lunch or a drink at sunset, or bring everyone together for the day you have been planning.');

-- About
select pg_temp.swap_copy('about', 'heading',
  'A welcoming place on the waterfront',
  'More Than a Destination. *A Place to Belong.*');
select pg_temp.swap_copy('about', 'introduction',
  'Bayfront-Oasis Events Place & Resto Bar is a waterfront destination for dining and special occasions. It is one address for an unhurried meal, a drink as the light changes over the bay, and the celebrations that families and companies plan months ahead.',
  'Bayfront Oasis sits right on the water in Cataingan, Masbate. A quiet lunch, a drink as the light changes over the bay, the celebration a family has planned for months: each one gets the same warm welcome.');
select pg_temp.swap_copy('about', 'philosophy_heading', 'How we host', 'The way we welcome you');
select pg_temp.swap_copy('about', 'philosophy',
  'We believe hospitality is attention. Guests should feel expected when they arrive and unhurried while they stay, whether they have booked a table for two or the whole venue.',
  'To us, hospitality is attention. You should feel expected when you arrive and unhurried while you stay, whether you booked a table for two or the whole venue.');
select pg_temp.swap_copy('about', 'dining_heading', 'The dining experience', 'At the table');
select pg_temp.swap_copy('about', 'dining',
  'The resto bar serves food and drinks through the day and into the evening. Reserve a table ahead for sunset, or speak to us about set menus for a group.',
  'The resto bar serves food and drinks through the day and into the evening. Book ahead for a table at sunset, or talk to us about a set menu for your group.');

update public.site_content
   set content = jsonb_set(content, '{highlights}', jsonb_build_array(
     jsonb_build_object('title', 'On the waterfront', 'body', 'The bay is the backdrop to every meal and every celebration.'),
     jsonb_build_object('title', 'Events place', 'body', 'Room for weddings, birthdays, anniversaries, company gatherings and private occasions.'),
     jsonb_build_object('title', 'Resto bar', 'body', 'Food and drinks for an easy lunch, a long dinner or an evening out.')
   ))
 where key = 'about'
   and content -> 'highlights' = jsonb_build_array(
     jsonb_build_object('title', 'On the waterfront', 'body', 'A setting beside the bay for meals and celebrations alike.'),
     jsonb_build_object('title', 'Events place', 'body', 'Space for weddings, birthdays, anniversaries, corporate gatherings and private events.'),
     jsonb_build_object('title', 'Resto bar', 'body', 'Food and drinks for an easy lunch, dinner, or an evening out.')
   );

-- Events
select pg_temp.swap_copy('events_intro', 'heading', 'Events and celebrations', 'Celebrate Life''s *Beautiful Moments.*');
select pg_temp.swap_copy('events_intro', 'body',
  'Choose the kind of occasion you are planning to see how we can host it. Packages and pricing are arranged with our team, so send an inquiry and we will reply with what is available for your date.',
  'From intimate gatherings to grand celebrations, make every occasion extraordinary at Bayfront Oasis. Choose your occasion below, then send an inquiry and our team will tell you what is available on your date.');

-- Dining
select pg_temp.swap_copy('dining_intro', 'heading', 'Restaurant and bar', 'Savor the Moment. *Stay for the View.*');
select pg_temp.swap_copy('dining_intro', 'body',
  'Our menu, by category. Availability is updated by our team through the day.',
  'Good food, a cold drink and the bay beside your table. Come with family, with friends, or with the one person you most want to share it with.');

-- Gallery
select pg_temp.swap_copy('gallery_intro', 'heading', 'Gallery', 'A Glimpse of the *Bayfront Experience.*');
select pg_temp.swap_copy('gallery_intro', 'body',
  'The bay, the rooms, the table and the celebrations held here.',
  'Every corner has a story. Every moment becomes a memory.');

-- Contact
select pg_temp.swap_copy('contact_intro', 'heading', 'Visit or get in touch', 'We''d Love to *Welcome You.*');
select pg_temp.swap_copy('contact_intro', 'body',
  'For reservations, event inquiries and anything else, reach us through the details below or send a reservation request online.',
  'Have a question, a date in mind, or a celebration to plan? Call us, find us on the map, or send a reservation request. We are happy to help.');
