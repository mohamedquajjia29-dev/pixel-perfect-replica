-- Roles
create type public.app_role as enum ('admin', 'user');

create table public.user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade not null,
  role public.app_role not null,
  unique (user_id, role)
);
grant select on public.user_roles to authenticated;
grant all on public.user_roles to service_role;
alter table public.user_roles enable row level security;
create policy "Users read own roles" on public.user_roles for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles where user_id = _user_id and role = _role)
$$;

-- Profiles
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  created_at timestamptz not null default now()
);
grant select, update on public.profiles to authenticated;
grant all on public.profiles to service_role;
alter table public.profiles enable row level security;
create policy "Read own profile or admin" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.has_role((select auth.uid()), 'admin')));
create policy "Update own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(coalesce(new.email, ''), '@', 1)))
  on conflict (id) do nothing;
  if not exists (select 1 from public.user_roles where role = 'admin') then
    insert into public.user_roles (user_id, role) values (new.id, 'admin') on conflict do nothing;
  end if;
  return new;
end $$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- Competitions
create table public.competitions (
  id integer primary key,
  slug text not null unique,
  name_ar text not null,
  name_fr text not null,
  country_ar text not null default '',
  country_fr text not null default '',
  logo_url text not null default '',
  season integer not null,
  description_ar text not null default '',
  description_fr text not null default '',
  is_popular boolean not null default false,
  sort_order integer not null default 100,
  published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.teams (
  id integer primary key,
  name text not null,
  logo_url text not null default '',
  country text not null default '',
  updated_at timestamptz not null default now()
);
create index teams_name_idx on public.teams (lower(name));

create table public.fixtures (
  id bigint primary key,
  competition_id integer not null references public.competitions(id) on delete cascade,
  season integer not null,
  round text not null default '',
  kickoff_at timestamptz not null,
  status_short text not null default 'NS',
  elapsed integer,
  home_team_id integer not null,
  away_team_id integer not null,
  home_name text not null,
  away_name text not null,
  home_logo text not null default '',
  away_logo text not null default '',
  home_goals integer,
  away_goals integer,
  venue text not null default '',
  is_featured boolean not null default false,
  synced_at timestamptz not null default now()
);
create index fixtures_kickoff_idx on public.fixtures (kickoff_at);
create index fixtures_competition_kickoff_idx on public.fixtures (competition_id, kickoff_at);
create index fixtures_status_idx on public.fixtures (status_short);
create index fixtures_home_team_idx on public.fixtures (home_team_id);
create index fixtures_away_team_idx on public.fixtures (away_team_id);

create table public.match_events (
  id uuid primary key default gen_random_uuid(),
  fixture_id bigint not null references public.fixtures(id) on delete cascade,
  sort_index integer not null default 0,
  minute integer,
  extra_minute integer,
  team_id integer,
  player text not null default '',
  assist text not null default '',
  type text not null default '',
  detail text not null default ''
);
create index match_events_fixture_idx on public.match_events (fixture_id, sort_index);

create table public.match_statistics (
  fixture_id bigint not null references public.fixtures(id) on delete cascade,
  team_id integer not null,
  stats jsonb not null default '{}'::jsonb,
  synced_at timestamptz not null default now(),
  primary key (fixture_id, team_id)
);

create table public.standings (
  competition_id integer not null references public.competitions(id) on delete cascade,
  season integer not null,
  group_name text not null default '',
  team_id integer not null,
  rank integer not null,
  team_name text not null,
  team_logo text not null default '',
  played integer not null default 0,
  won integer not null default 0,
  drawn integer not null default 0,
  lost integer not null default 0,
  goals_for integer not null default 0,
  goals_against integer not null default 0,
  goal_diff integer not null default 0,
  points integer not null default 0,
  zone text not null default '',
  synced_at timestamptz not null default now(),
  primary key (competition_id, season, group_name, team_id)
);

create table public.broadcasters (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  url text not null,
  territory text not null default '',
  competition_id integer references public.competitions(id) on delete cascade,
  verified boolean not null default false,
  published boolean not null default false,
  created_at timestamptz not null default now()
);
create index broadcasters_competition_idx on public.broadcasters (competition_id);

create table public.advertisements (
  placement text primary key,
  enabled boolean not null default false,
  slot_id text not null default '',
  updated_at timestamptz not null default now()
);

create table public.site_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create table public.pages (
  slug text primary key,
  title_ar text not null,
  title_fr text not null,
  body_ar text not null default '',
  body_fr text not null default '',
  published boolean not null default true,
  sort_order integer not null default 100,
  updated_at timestamptz not null default now()
);

-- Private cache + sync log (server only)
create table public.api_cache (
  key text primary key,
  payload jsonb,
  fetched_at timestamptz,
  locked_until timestamptz,
  ok boolean not null default true,
  error text
);
create table public.api_sync_log (
  id bigint generated always as identity primary key,
  endpoint text not null,
  ok boolean not null,
  error text,
  created_at timestamptz not null default now()
);
create index api_sync_log_created_idx on public.api_sync_log (created_at desc);
grant all on public.api_cache, public.api_sync_log to service_role;
alter table public.api_cache enable row level security;
alter table public.api_sync_log enable row level security;

create or replace function public.claim_refresh(_key text, _ttl_seconds integer)
returns boolean language plpgsql set search_path = public as $$
declare claimed boolean;
begin
  insert into public.api_cache (key, locked_until) values (_key, now() + interval '25 seconds')
  on conflict (key) do update set locked_until = now() + interval '25 seconds'
    where (api_cache.fetched_at is null or api_cache.fetched_at < now() - make_interval(secs => _ttl_seconds))
      and (api_cache.locked_until is null or api_cache.locked_until < now())
  returning true into claimed;
  return coalesce(claimed, false);
end $$;
revoke execute on function public.claim_refresh(text, integer) from public, anon, authenticated;
grant execute on function public.claim_refresh(text, integer) to service_role;

-- Grants
grant select on public.competitions, public.teams, public.fixtures, public.match_events, public.match_statistics,
  public.standings, public.broadcasters, public.advertisements, public.site_settings, public.pages to anon, authenticated;
grant insert, update, delete on public.competitions, public.broadcasters, public.advertisements, public.site_settings, public.pages to authenticated;
grant update on public.fixtures to authenticated;
grant all on public.competitions, public.teams, public.fixtures, public.match_events, public.match_statistics,
  public.standings, public.broadcasters, public.advertisements, public.site_settings, public.pages to service_role;

alter table public.competitions enable row level security;
alter table public.teams enable row level security;
alter table public.fixtures enable row level security;
alter table public.match_events enable row level security;
alter table public.match_statistics enable row level security;
alter table public.standings enable row level security;
alter table public.broadcasters enable row level security;
alter table public.advertisements enable row level security;
alter table public.site_settings enable row level security;
alter table public.pages enable row level security;

-- Policies
do $$
declare t text; cond text;
begin
  -- fully public match data
  foreach t in array array['teams','match_events','match_statistics','standings'] loop
    execute format('create policy "Anyone reads %1$s" on public.%1$I for select to anon, authenticated using (true)', t);
  end loop;
  execute 'create policy "Anyone reads fixtures" on public.fixtures for select to anon, authenticated using (true)';
  execute 'create policy "Admins update fixtures" on public.fixtures for update to authenticated using ((select public.has_role((select auth.uid()), ''admin''))) with check ((select public.has_role((select auth.uid()), ''admin'')))';

  -- admin-managed content
  foreach t in array array['competitions','broadcasters','pages','advertisements','site_settings'] loop
    cond := case t when 'broadcasters' then 'published and verified' when 'advertisements' then 'true' when 'site_settings' then 'true' else 'published' end;
    execute format('create policy "Public reads %1$s" on public.%1$I for select to anon using (%2$s)', t, cond);
    execute format('create policy "Signed-in reads %1$s" on public.%1$I for select to authenticated using ((%2$s) or (select public.has_role((select auth.uid()), ''admin'')))', t, cond);
    execute format('create policy "Admins insert %1$s" on public.%1$I for insert to authenticated with check ((select public.has_role((select auth.uid()), ''admin'')))', t);
    execute format('create policy "Admins update %1$s" on public.%1$I for update to authenticated using ((select public.has_role((select auth.uid()), ''admin''))) with check ((select public.has_role((select auth.uid()), ''admin'')))', t);
    execute format('create policy "Admins delete %1$s" on public.%1$I for delete to authenticated using ((select public.has_role((select auth.uid()), ''admin'')))', t);
  end loop;
end $$;

do $$
begin
  if exists (select 1 from pg_policies where roles && array['public', 'anon']::name[] and concat(qual, ' ', with_check) ~ '(^|[^A-Za-z0-9_.]|public\.)has_role\(') then
    raise exception 'a policy that calls has_role still applies to anon';
  end if;
end $$;
revoke execute on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;

-- Seed: competitions
insert into public.competitions (id, slug, name_ar, name_fr, country_ar, country_fr, logo_url, season, is_popular, sort_order, description_ar, description_fr) values
(2, 'champions-league', 'دوري أبطال أوروبا', 'Ligue des champions de l''UEFA', 'أوروبا', 'Europe', 'https://media.api-sports.io/football/leagues/2.png', 2026, true, 1,
 $t$دوري أبطال أوروبا هو أعرق مسابقة للأندية في القارة الأوروبية، انطلقت عام 1955 باسم كأس الأندية الأوروبية البطلة. تجمع المسابقة كل موسم أفضل الأندية من الدوريات الوطنية، وتبدأ بمرحلة الدوري ثم الأدوار الإقصائية وصولاً إلى المباراة النهائية.$t$,
 $t$La Ligue des champions est la plus prestigieuse compétition de clubs du continent européen. Créée en 1955 sous le nom de Coupe des clubs champions européens, elle réunit chaque saison les meilleurs clubs des championnats nationaux, d'une phase de ligue jusqu'à la finale.$t$),
(39, 'premier-league', 'الدوري الإنجليزي الممتاز', 'Premier League', 'إنجلترا', 'Angleterre', 'https://media.api-sports.io/football/leagues/39.png', 2026, true, 2,
 $t$الدوري الإنجليزي الممتاز هو أعلى درجات كرة القدم في إنجلترا، وقد تأسس بصيغته الحالية عام 1992. يتنافس فيه عشرون نادياً على مدى ثمانٍ وثلاثين جولة، ويهبط أصحاب المراكز الثلاثة الأخيرة إلى دوري الدرجة الأولى.$t$,
 $t$La Premier League est la première division du football anglais, créée sous sa forme actuelle en 1992. Vingt clubs s'y affrontent sur trente-huit journées, et les trois derniers du classement sont relégués en Championship.$t$),
(140, 'la-liga', 'الدوري الإسباني', 'La Liga', 'إسبانيا', 'Espagne', 'https://media.api-sports.io/football/leagues/140.png', 2026, true, 3,
 $t$الدوري الإسباني لكرة القدم، المعروف باسم «لاليغا»، انطلق عام 1929 ويضم عشرين نادياً. يشتهر بالمواجهات الكبرى بين أنديته العريقة وبأسلوب لعب يعتمد على المهارة والاستحواذ.$t$,
 $t$Le championnat d'Espagne, connu sous le nom de La Liga, a vu le jour en 1929 et réunit vingt clubs. Il est réputé pour les grandes affiches entre ses clubs historiques et pour un jeu fondé sur la technique et la possession.$t$),
(135, 'serie-a', 'الدوري الإيطالي', 'Serie A', 'إيطاليا', 'Italie', 'https://media.api-sports.io/football/leagues/135.png', 2026, true, 4,
 $t$الدوري الإيطالي «سيري آ» هو الدرجة الأولى لكرة القدم في إيطاليا، ويُلعب بنظام الدوري من مجموعة واحدة منذ موسم 1929–1930. يضم عشرين نادياً ويُعرف تاريخياً بقوته التكتيكية والدفاعية.$t$,
 $t$La Serie A est la première division italienne, disputée en poule unique depuis la saison 1929-1930. Elle compte vingt clubs et reste historiquement associée à une grande rigueur tactique et défensive.$t$),
(78, 'bundesliga', 'الدوري الألماني', 'Bundesliga', 'ألمانيا', 'Allemagne', 'https://media.api-sports.io/football/leagues/78.png', 2026, true, 5,
 $t$الدوري الألماني «بوندسليغا» تأسس عام 1963 ويضم ثمانية عشر نادياً يخوض كل منها أربعاً وثلاثين مباراة في الموسم. يتميز بالحضور الجماهيري الكبير وبكثرة الأهداف.$t$,
 $t$La Bundesliga, fondée en 1963, réunit dix-huit clubs qui disputent chacun trente-quatre matchs par saison. Elle se distingue par ses stades pleins et par un grand nombre de buts.$t$),
(61, 'ligue-1', 'الدوري الفرنسي', 'Ligue 1', 'فرنسا', 'France', 'https://media.api-sports.io/football/leagues/61.png', 2026, true, 6,
 $t$الدوري الفرنسي «ليغ 1» هو أعلى مسابقة لكرة القدم الاحترافية في فرنسا، وقد انطلق عام 1932. يضم ثمانية عشر نادياً ويُعرف بكونه منجماً للمواهب الشابة.$t$,
 $t$La Ligue 1 est le plus haut niveau du football professionnel français, lancé en 1932. Elle compte dix-huit clubs et est reconnue comme un vivier de jeunes talents.$t$),
(200, 'botola-pro', 'البطولة الاحترافية المغربية', 'Botola Pro', 'المغرب', 'Maroc', 'https://media.api-sports.io/football/leagues/200.png', 2026, true, 7,
 $t$البطولة الاحترافية «البطولة برو» هي الدرجة الأولى لكرة القدم في المغرب، وتُنظَّم منذ استقلال البلاد عام 1956. يتنافس فيها ستة عشر نادياً، وتتأهل الأندية المتصدرة إلى المسابقات الإفريقية.$t$,
 $t$La Botola Pro est la première division du football marocain, organisée depuis l'indépendance du pays en 1956. Seize clubs s'y affrontent, et les mieux classés se qualifient pour les compétitions africaines.$t$),
(12, 'caf-champions-league', 'دوري أبطال إفريقيا', 'Ligue des champions de la CAF', 'إفريقيا', 'Afrique', 'https://media.api-sports.io/football/leagues/12.png', 2026, true, 8,
 $t$دوري أبطال إفريقيا هو أهم مسابقة للأندية في القارة الإفريقية، وقد أقيمت نسخته الأولى عام 1964. يشارك فيه أبطال الدوريات الوطنية، ويتأهل الفائز باللقب إلى كأس العالم للأندية.$t$,
 $t$La Ligue des champions de la CAF est la principale compétition de clubs du continent africain, dont la première édition s'est tenue en 1964. Elle réunit les champions nationaux, et le vainqueur se qualifie pour la Coupe du monde des clubs.$t$);

insert into public.advertisements (placement) values ('header'), ('home'), ('sidebar'), ('in_content'), ('footer');

insert into public.site_settings (key, value) values
('ads', '{"enabled": false, "adsense_client": ""}'::jsonb),
('general', '{"contact_email": "", "site_url": ""}'::jsonb),
('seo', jsonb_build_object(
  'title_ar', 'كورة بلس — كرة القدم مباشرة وفي كل مكان',
  'title_fr', 'Koora Plus — Le football, en direct et partout',
  'description_ar', 'نتائج مباشرة، مباريات اليوم، ترتيب الدوريات وإحصائيات المباريات لأهم البطولات العربية والأوروبية والإفريقية.',
  'description_fr', 'Scores en direct, matchs du jour, classements et statistiques des grandes compétitions européennes, arabes et africaines.'));

insert into public.pages (slug, sort_order, title_ar, title_fr, body_ar, body_fr) values
('about', 1, 'من نحن', 'À propos',
$t$كورة بلس منصة مستقلة لمعلومات كرة القدم: مواعيد المباريات، النتائج المباشرة، ترتيب الدوريات وإحصائيات اللقاءات.

## ما الذي نقدمه
نعرض بيانات المباريات كما تصلنا من مزوّد بيانات رياضية مرخّص، مع توقيت آخر تحديث. عندما لا تتوفر معلومة، نترك مكانها فارغاً ولا نختلقها.

## ما الذي لا نقدمه
لا نبث المباريات ولا نضع روابط لبث غير مرخّص. نشير فقط إلى الجهات الناقلة الرسمية بعد التحقق منها.$t$,
$t$Koora Plus est une plateforme indépendante d'information sur le football : calendrier, scores en direct, classements et statistiques de match.

## Ce que nous proposons
Nous affichons les données telles qu'elles nous parviennent d'un fournisseur de données sportives sous licence, avec l'heure de la dernière mise à jour. Lorsqu'une information manque, nous laissons l'espace vide plutôt que de l'inventer.

## Ce que nous ne proposons pas
Nous ne diffusons aucun match et ne publions aucun lien vers des flux non autorisés. Nous indiquons uniquement les diffuseurs officiels, après vérification.$t$),
('contact', 2, 'اتصل بنا', 'Contact',
$t$يسعدنا تلقي ملاحظاتكم، تصحيحاتكم واقتراحاتكم حول محتوى الموقع.

## متى تراسلنا
إذا لاحظت خطأ في نتيجة أو موعد مباراة، أو كانت لديك ملاحظة حول جهة ناقلة، أو استفسار يخص الإعلانات أو الخصوصية.$t$,
$t$Vos remarques, corrections et suggestions sur le contenu du site sont les bienvenues.

## Quand nous écrire
Si vous constatez une erreur dans un score ou un horaire, si vous avez une remarque sur un diffuseur, ou une question concernant la publicité ou la confidentialité.$t$),
('privacy', 3, 'سياسة الخصوصية', 'Politique de confidentialité',
$t$توضح هذه الصفحة ما نجمعه من معلومات عند زيارتك لكورة بلس وكيف نستخدمها.

## المعلومات التي نجمعها
نحفظ على جهازك اختيار اللغة واختياراتك بخصوص ملفات تعريف الارتباط. نقيس عدد الزيارات دون تحديد هويتك. لا نطلب منك إنشاء حساب لتصفح الموقع.

## الإعلانات
عند تفعيل الإعلانات، قد يستخدم مزوّد الإعلانات ملفات تعريف الارتباط لعرض الإعلانات وقياسها، وذلك فقط بعد موافقتك حيث تكون الموافقة مطلوبة.

## اختياراتك
يمكنك تغيير اختياراتك في أي وقت من رابط «إعدادات ملفات تعريف الارتباط» أسفل كل صفحة.

## التواصل
لأي سؤال يخص بياناتك، راسلنا عبر صفحة «اتصل بنا».$t$,
$t$Cette page explique quelles informations nous recueillons lorsque vous visitez Koora Plus et comment nous les utilisons.

## Informations recueillies
Nous enregistrons sur votre appareil votre choix de langue et vos choix concernant les cookies. Nous mesurons le nombre de visites sans vous identifier. Aucun compte n'est nécessaire pour consulter le site.

## Publicité
Lorsque la publicité est activée, le fournisseur publicitaire peut utiliser des cookies pour afficher et mesurer les annonces, uniquement après votre accord là où il est requis.

## Vos choix
Vous pouvez modifier vos choix à tout moment via le lien « Paramètres des cookies » en bas de chaque page.

## Contact
Pour toute question relative à vos données, écrivez-nous via la page Contact.$t$),
('cookies', 4, 'سياسة ملفات تعريف الارتباط', 'Politique relative aux cookies',
$t$ملفات تعريف الارتباط ملفات صغيرة تُحفظ على جهازك عند زيارة موقع ما.

## الضرورية
تُستخدم لتشغيل الموقع وحفظ اختيار اللغة واختياراتك بخصوص الموافقة. لا يمكن تعطيلها.

## القياس
تساعدنا على معرفة عدد الزيارات وكيفية استخدام الموقع. نعدّ الزيارات دون تحديد هويتك، ونقيس التفاعل الإضافي فقط إذا وافقت.

## الإعلانات
تُستخدم لعرض الإعلانات وقياس أدائها، ولا تُفعَّل إلا بموافقتك حيث تكون الموافقة مطلوبة.

## تغيير اختياراتك
افتح «إعدادات ملفات تعريف الارتباط» أسفل أي صفحة لتعديل اختياراتك في أي وقت.$t$,
$t$Les cookies sont de petits fichiers enregistrés sur votre appareil lorsque vous visitez un site.

## Nécessaires
Ils servent au fonctionnement du site et à mémoriser votre langue et vos choix de consentement. Ils ne peuvent pas être désactivés.

## Mesure d'audience
Ils nous aident à connaître le nombre de visites et l'usage du site. Nous comptons les visites sans vous identifier et ne mesurons les interactions supplémentaires que si vous l'acceptez.

## Publicité
Ils servent à afficher les annonces et à en mesurer la performance, et ne sont activés qu'avec votre accord là où il est requis.

## Modifier vos choix
Ouvrez « Paramètres des cookies » en bas de n'importe quelle page pour modifier vos choix à tout moment.$t$),
('terms', 5, 'الشروط والأحكام', 'Conditions d''utilisation',
$t$باستخدامك لكورة بلس فإنك توافق على الشروط التالية.

## طبيعة الخدمة
الموقع يقدم معلومات كروية لأغراض إعلامية فقط. نسعى إلى الدقة، لكن البيانات تصلنا من مزوّد خارجي وقد تتأخر أو تتضمن أخطاء، ولا نضمن خلوّها منها.

## الملكية الفكرية
أسماء وشعارات الأندية والمسابقات ملك لأصحابها وتُعرض لأغراض التعريف فقط. لا يجوز إعادة نشر محتوى الموقع التحريري دون إذن.

## البث
كورة بلس لا يبث المباريات ولا يستضيف أو يربط بأي بث غير مرخّص.

## المسؤولية
لا نتحمل مسؤولية أي قرار يُتخذ بناءً على المعلومات المعروضة في الموقع.

## التعديلات
قد نحدّث هذه الشروط، ويُعدّ استمرارك في استخدام الموقع قبولاً بالنسخة المحدّثة.$t$,
$t$En utilisant Koora Plus, vous acceptez les conditions suivantes.

## Nature du service
Le site fournit des informations sur le football à titre informatif uniquement. Nous visons l'exactitude, mais les données proviennent d'un fournisseur tiers ; elles peuvent être retardées ou contenir des erreurs, et nous ne garantissons pas leur exhaustivité.

## Propriété intellectuelle
Les noms et logos des clubs et des compétitions appartiennent à leurs propriétaires et sont affichés à des fins d'identification uniquement. Le contenu éditorial du site ne peut être republié sans autorisation.

## Diffusion
Koora Plus ne diffuse aucun match et n'héberge ni ne référence aucun flux non autorisé.

## Responsabilité
Nous déclinons toute responsabilité quant aux décisions prises sur la base des informations affichées sur le site.

## Modifications
Ces conditions peuvent être mises à jour ; la poursuite de l'utilisation du site vaut acceptation de la version en vigueur.$t$),
('advertising', 6, 'الإفصاح عن الإعلانات', 'Mentions publicitaires',
$t$قد يعرض كورة بلس إعلانات لتمويل تشغيل الموقع.

## كيف نعرض الإعلانات
كل مساحة إعلانية تحمل تسمية «إعلان» واضحة ومفصولة عن معلومات المباريات. لا نستخدم نوافذ منبثقة أو إعادة توجيه قسرية، ولا أزرار مشاهدة أو تشغيل وهمية.

## الاستقلالية
الإعلانات لا تؤثر على النتائج أو الترتيب أو أي بيانات كروية معروضة في الموقع.

## الجهات الناقلة
زر «الناقل الرسمي» يشير فقط إلى جهات بث مرخّصة تم التحقق منها، وليس إعلاناً مدفوعاً ما لم يُذكر ذلك صراحة.$t$,
$t$Koora Plus peut afficher de la publicité pour financer le fonctionnement du site.

## Comment les annonces sont affichées
Chaque emplacement publicitaire porte clairement la mention « Publicité » et reste séparé des informations de match. Nous n'utilisons ni fenêtres surgissantes, ni redirections forcées, ni faux boutons de lecture.

## Indépendance
La publicité n'a aucune influence sur les scores, les classements ou les autres données affichées sur le site.

## Diffuseurs
Le bouton « Diffuseur officiel » renvoie uniquement vers des diffuseurs autorisés et vérifiés ; il ne s'agit pas d'une annonce payante, sauf mention explicite.$t$);
