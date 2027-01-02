-- Event copy, January 2027: plainer summaries and descriptions for the six kinds of event.
--
-- Only the summary and the description change. Names, addresses, photographs, guest limits and
-- packages are not touched. Each line is replaced only where it still holds the earlier wording;
-- anything the business has rewritten in Dashboard > Event packages is left as it is. Safe to
-- run more than once.

create or replace function pg_temp.swap_event_summary(p_slug text, p_old text, p_new text)
returns void
language sql
as $$
  update public.event_types set summary = p_new where slug = p_slug and summary = p_old;
$$;

create or replace function pg_temp.swap_event_description(p_slug text, p_old text, p_new text)
returns void
language sql
as $$
  update public.event_types set description = p_new where slug = p_slug and description = p_old;
$$;

-- Weddings
select pg_temp.swap_event_summary('weddings',
  'Ceremonies and receptions by the water.',
  'Say "I do" with the bay behind you.');
select pg_temp.swap_event_description('weddings',
  'Say your vows and celebrate with the people who matter most, with the bay as your backdrop. Tell us about the day you have in mind and our team will help you plan each part of it.',
  'Hold your ceremony, your reception or both beside the water. Tell us your date and guest count, and we''ll help you plan the day.');

-- Birthday Celebrations
select pg_temp.swap_event_summary('birthday-celebrations',
  'Milestones and yearly traditions, marked properly.',
  'From first birthdays to seventieths.');
-- The description on the live site was rewritten in the dashboard; a database that was never
-- edited still holds the one it was set up with. Either is replaced.
select pg_temp.swap_event_description('birthday-celebrations',
  'Make every birthday a special occasion worth celebrating. Whether it''s an intimate gathering with loved ones or a grand celebration with family and friends, enjoy memorable moments, delightful food, and a beautiful setting by the bay. Let us make your special day truly unforgettable.',
  'Bring family and friends together for good food by the bay. Tell us who''s celebrating and how many are coming, and we''ll help with the rest.');
select pg_temp.swap_event_description('birthday-celebrations',
  'From a first birthday to a seventieth, gather your guests for good food and an easy afternoon or evening by the bay.',
  'Bring family and friends together for good food by the bay. Tell us who''s celebrating and how many are coming, and we''ll help with the rest.');

-- Anniversaries
select pg_temp.swap_event_summary('anniversaries',
  'An evening set aside for the two of you, or for everyone who shared the years.',
  'Dinner for two, or a party for everyone.');
select pg_temp.swap_event_description('anniversaries',
  'Mark the years together with a quiet dinner for two or a gathering of family and friends.',
  'Keep it quiet with a table by the bay, or invite the people who''ve shared the years with you.');

-- Corporate Gatherings
select pg_temp.swap_event_summary('corporate-gatherings',
  'Company dinners, team days and client events.',
  'Take the team out of the office.');
select pg_temp.swap_event_description('corporate-gatherings',
  'Bring your team or your clients together away from the office. Share your programme and headcount and we will arrange the space and the menu around it.',
  'Hold your company dinner, team day or client event by the bay. Send us your program and headcount, and we''ll arrange the space and menu around them.');

-- Family Celebrations (the summary stays as it is)
select pg_temp.swap_event_description('family-celebrations',
  'A comfortable setting for the occasions that bring the whole family to one table.',
  'Get the whole family around one table, with good food and the bay beside you.');

-- Private Events
select pg_temp.swap_event_summary('private-events',
  'The venue arranged around your own occasion.',
  'Have something else in mind?');
select pg_temp.swap_event_description('private-events',
  'Planning something that does not fit a category? Tell us what you have in mind and we will work out the details with you.',
  'Tell us what you''re planning, when, and how many are coming. We''ll work out the details with you.');
