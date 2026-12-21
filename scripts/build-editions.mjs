/* Tube Media — builds the World University 101 HTML landing pages (one per PDF),
   each with its title, what the course covers, the lesson list, a download link,
   Article + BreadcrumbList schema and a link from the World University index.
   No dependencies. Run by .github/workflows/seo.yml, or by hand:
   node scripts/build-editions.mjs */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SITE = 'https://youtubemedia.com';
const OG = SITE + '/images/og/tube-media.png';

const COURSES = [
  {
    slug: 'physics-101', title: 'Physics 101', tag: 'Physics',
    subtitle: 'How things move, heat up, shine, flow and fall — the rules of the physical world, with African examples from solar power to the sky over Nabta Playa.',
    desc: 'Physics 101, University Edition — measurement, motion and forces, energy, heat, waves, electricity, gravity and the atom, with African examples. Free PDF from Tube Media World University.',
    intro: 'Physics is the study of matter, energy, motion and force — the rules that everything follows, from a falling stone to a satellite. This course is nine lessons long, uses algebra and simple arithmetic only, and pairs every rule with an experiment you can do with everyday objects.',
    lessons: ['Measurement and the physics mindset', 'Motion and forces', 'Energy and work', 'Heat and temperature', 'Waves, sound and light', 'Electricity and magnetism', 'Gravity and the sky', 'Inside the atom', 'Doing physics']
  },
  {
    slug: 'chemistry-101', title: 'Chemistry 101', tag: 'Chemistry',
    subtitle: 'Matter, atoms, reactions and water — and the chemistry behind soap, dyeing, salt, medicine, fermentation and clean water.',
    desc: 'Chemistry 101, University Edition — matter, atoms, the periodic table, reactions, acids and bases, water, organic chemistry and chemistry in African craft and industry. Free PDF from Tube Media World University.',
    intro: 'Chemistry is the study of what things are made of and how they change. This course starts from atoms and builds to water, food, medicine, soap, dyeing and the environment, in nine lessons with simple arithmetic and no previous chemistry.',
    lessons: ['Matter and atoms', 'The periodic table', 'Chemical reactions', 'Acids, bases and salts', 'The chemistry of water', 'Organic chemistry', 'The chemistry of life', 'Chemistry in African craft and industry', 'Doing chemistry safely']
  },
  {
    slug: 'earth-climate-101', title: 'Earth and Climate Science 101', tag: 'Earth &amp; climate',
    subtitle: 'Tectonics, rocks, water, weather and the climate crisis — with Africa\'s deserts, rainforests, rift, coasts and the knowledge of the communities that live there.',
    desc: 'Earth and Climate Science 101, University Edition — plate tectonics, rocks, water, weather, the climate crisis, African environments, energy and hazards. Free PDF from Tube Media World University.',
    intro: 'Earth science studies the planet and its systems — rock, water, air and life — and the climate science in this course is built on the same idea. It is nine lessons on Earth\'s structure, its water and weather, the climate crisis and the environments of Africa.',
    lessons: ['Earth\'s structure and plate tectonics', 'Rocks, minerals and soil', 'Water', 'Weather and climate', 'The climate crisis', 'African environments', 'Energy and resources', 'Hazards and risk', 'Doing Earth science']
  },
  {
    slug: 'computer-science-101', title: 'Computer Science and Digital Skills 101', tag: 'Computing',
    subtitle: 'How computers and the internet work, logic, first programs, data, the web, security and using AI honestly — written for a phone-first learner.',
    desc: 'Computer Science and Digital Skills 101 — how computers and the internet work, logic and algorithms, first programs, data, the web, security, privacy and using AI honestly. Free PDF from Tube Media World University.',
    intro: 'Computer science is not only programming; it is the study of how to solve problems with machines. This course starts with what a computer is and builds to logic, networks, data, the web, security and using AI honestly, in nine lessons.',
    lessons: ['What a computer is', 'Logic and algorithms', 'Networks and the internet', 'Programming basics', 'Data and databases', 'The web', 'Security and privacy', 'AI and automation', 'Your learning plan']
  },
  {
    slug: 'economics-101', title: 'Economics and Cooperative Economics 101', tag: 'Economics',
    subtitle: 'Scarcity, money, trade, the colonial economy, inflation and development — and how cooperatives, tontines, stokvels and mobile money work for ordinary people.',
    desc: 'Economics and Cooperative Economics 101 — scarcity, money, trade, the colonial economy, inflation, development, cooperatives, tontines, stokvels and mobile money. Free PDF from Tube Media World University.',
    intro: 'Economics is how people and societies use scarce things — money, work, land and time — and how those choices are made. This course is nine lessons on value, trade, money, government and development, including cooperatives, tontines and stokvels.',
    lessons: ['What economics is', 'Value, money and markets', 'Production, work and cooperatives', 'Trade and exchange', 'The colonial economy and its legacy', 'Money, banks and public finance', 'Government and the economy', 'Development and inequality', 'Doing economics']
  },
  {
    slug: 'politics-governance-101', title: 'Politics and Governance 101', tag: 'Politics',
    subtitle: 'Power, the state, African political thought, democracy, rights, accountability and peace — and how to take part without hate.',
    desc: 'Politics and Governance 101 — power and authority, the state, African political thought, democracy, rights, accountability, conflict and peace. Free PDF from Tube Media World University.',
    intro: 'Politics is how groups of people decide who gets what, who decides, and how disagreements are settled. This course is a nine-lesson introduction to power, the state, African political thought, democracy, rights, accountability and peace.',
    lessons: ['Power and authority', 'The state and its branches', 'African political thought and institutions', 'Colonial rule and the state after independence', 'Democracy and participation', 'Rights, law and courts', 'Corruption and accountability', 'Conflict, peace and security', 'Doing politics']
  },
  {
    slug: 'law-human-rights-101', title: 'Law and Human Rights 101', tag: 'Law',
    subtitle: 'What law is, legal systems in Africa, the African Charter, land and resource rights, access to justice and how rights are defended.',
    desc: 'Law and Human Rights 101 — what law is, legal systems in Africa, the African Charter, constitutional rights, land and resource rights, access to justice and defending rights. Free PDF from Tube Media World University.',
    intro: 'Law is the set of rules a society makes and enforces. Human rights are the protections every person is owed simply for being human. This course is a nine-lesson introduction to both, from legal systems in Africa to land rights and access to justice.',
    lessons: ['What law is', 'Legal systems in Africa', 'Rights — universal and African', 'Colonial law and legal reform', 'Constitutional rights and their limits', 'Everyday law', 'Land and natural resources', 'Access to justice', 'Defending rights']
  },
  {
    slug: 'african-languages-101', title: 'African Languages and Linguistics 101', tag: 'Languages',
    subtitle: 'How language works, Africa\'s languages and their families, sounds, scripts, grammar, multilingualism, literature and learning a language.',
    desc: 'African Languages and Linguistics 101 — what language is, Africa\'s language families, sounds and writing systems, grammar, language policy and learning an African language. Free PDF from Tube Media World University.',
    intro: 'Linguistics is the study of language: sounds, words, grammar, meaning and how people use them. This course is a nine-lesson introduction that starts from what language is, covers Africa\'s languages and their families, and ends with learning an African language.',
    lessons: ['What language is', 'Africa\'s languages and language families', 'Sounds and writing systems', 'Words and grammar', 'Language and society', 'Language policy, education and revival', 'Oral literature and written literature', 'Learning an African language', 'Doing linguistics']
  },
  {
    slug: 'philosophy-ubuntu-101', title: 'Philosophy and Ubuntu 101', tag: 'Philosophy',
    subtitle: 'Philosophy in Africa, Ubuntu and personhood, Maat, ethics, knowledge, liberation philosophy and the philosophy of the future.',
    desc: 'Philosophy and Ubuntu 101 — African philosophy, Ubuntu and personhood, Maat and harmony, ethics, knowledge, liberation philosophy and the philosophy of the future. Free PDF from Tube Media World University.',
    intro: 'Philosophy is the disciplined asking of the hardest questions: what is real, what is good, how do we know, and how should we live together? This course is nine lessons on African philosophy, Ubuntu, Maat, ethics and liberation philosophy.',
    lessons: ['What philosophy is', 'African philosophy', 'Ubuntu and personhood', 'Maat and harmony', 'Ethics', 'Knowledge and reality', 'Freedom and liberation philosophy', 'Philosophy of the future', 'Doing philosophy']
  },
  {
    slug: 'health-medicine-101', title: 'Health and Medicine 101', tag: 'Health',
    subtitle: 'Clean water, nutrition, infections, vaccines, first aid, mental health and health systems — what keeps people well and what to do when they are not.',
    desc: 'Health and Medicine 101 — clean water and sanitation, nutrition, infections, vaccines and immunity, first aid, mental health and health systems. Free PDF from Tube Media World University.',
    intro: 'Health is not only the absence of illness; it is the ability to live well, work and care for others. This course is nine lessons on the things that decide it: clean water, nutrition, infections, vaccines, first aid, mental health and health systems.',
    lessons: ['What health is', 'The body\'s basics', 'Clean water, sanitation and hygiene', 'Food, nutrition and hunger', 'Infections that still matter', 'Vaccines and immunity', 'First aid and emergencies', 'Mental health and long-term illness', 'Health systems and your part']
  },
  {
    slug: 'agriculture-food-101', title: 'Agriculture and Food Systems 101', tag: 'Food &amp; land',
    subtitle: 'Soil, water, seeds, livestock, markets, storage and the politics of food — how Africa feeds itself, and how it could feed itself better.',
    desc: 'Agriculture and Food Systems 101 — soil and fertility, water and rain, seeds and crops, livestock, farming as a business, storage, markets, land and agroecology. Free PDF from Tube Media World University.',
    intro: 'Agriculture is the science and business of food, and a food system is everything from the seed to the plate to the waste. This course is nine lessons on soil, water, seeds, livestock, markets, storage and the politics of food.',
    lessons: ['What a food system is', 'Soil, land and fertility', 'Water and rain', 'Seeds and crops', 'Livestock and pastoralism', 'Farming as a business', 'Storage, processing and food safety', 'Land, markets and policy', 'Agroecology and the climate']
  },
  {
    slug: 'arts-music-101', title: 'Arts and Music 101', tag: 'Arts',
    subtitle: 'Visual art, textiles, music, dance, film and design — Africa\'s creative traditions, the global music it gave the world, and how to make a living from it.',
    desc: 'Arts and Music 101 — visual art in Africa, textiles and design, music, performance and dance, film and digital media, the creative economy and heritage. Free PDF from Tube Media World University.',
    intro: 'Art is how people show meaning in form — in an image, a cloth, a song, a dance, a film. This course is nine lessons on Africa\'s art and music: what it is, where it came from, how to look at it and listen to it, and how artists make a living.',
    lessons: ['What art is', 'Visual art of Africa', 'Textiles and design', 'Music', 'Performance, dance and oral art', 'Film, photography and digital media', 'The creative economy', 'Heritage, museums and return', 'Doing art']
  },
  {
    slug: 'literature-oral-traditions-101', title: 'Literature and Oral Traditions 101', tag: 'Literature',
    subtitle: 'Oral epics, proverbs and griots, the first African novels, the writers who told independence, and how to read a story and write your own.',
    desc: 'Literature and Oral Traditions 101 — oral traditions, African epics, writing in African languages, the first novels, independence and after, and how to read a story and write your own. Free PDF from Tube Media World University.',
    intro: 'Literature is language made into art: a story, a poem, a play, an epic sung at a gathering. Africa has one of the oldest and richest literary traditions in the world, and this course is nine lessons on reading and writing it.',
    lessons: ['What literature is', 'Oral traditions', 'African epics', 'Writing in African languages', 'The first novels', 'Independence and after', 'Writing today', 'How to read a story', 'Writing your own']
  },
  {
    slug: 'education-learning-101', title: 'Education and Learning 101', tag: 'Education',
    subtitle: 'How people learn, the study methods that work, teaching, languages of instruction, learning for work — and how to build a learning habit that lasts.',
    desc: 'Education and Learning 101 — how people learn, study methods that work, reading and writing to learn, languages of instruction, teachers, learning for work and a learning habit. Free PDF from Tube Media World University.',
    intro: 'Education is the organised work of helping people learn; learning is what a person actually does. This course is nine lessons on how learning works, the methods that work, and how to build a learning habit that lasts.',
    lessons: ['What learning is', 'Study methods that work', 'Reading and writing to learn', 'Languages of instruction', 'Teachers and teaching', 'Learning outside school', 'Learning for work', 'A learning habit', 'Learning together']
  },
  {
    slug: 'financial-literacy-101', title: 'Financial Literacy 101', tag: 'Money skills',
    subtitle: 'Budgeting, saving, borrowing, banking, mobile money, insurance, income, scams and a one-page money plan — for real life and real prices.',
    desc: 'Financial Literacy 101 — budgeting, saving and interest, borrowing and debt, banks and mobile money, insurance, earning and records, scams and your rights, and a one-page money plan. Free PDF from Tube Media World University.',
    intro: 'Financial literacy is the knowledge and skill to manage money — to know where it comes from, where it goes, and what to do when it is not enough. This course is nine lessons and a one-page plan, and no jargon. It is general education, not personal financial advice.',
    lessons: ['Money and your goals', 'Budgeting that works', 'Saving and interest', 'Borrowing and debt', 'Banks, mobile money and safety', 'Insurance and risk', 'Earning, enterprise and records', 'Scams and your rights', 'Your one-page money plan']
  },
  {
    slug: 'business-entrepreneurship-101', title: 'Business and Entrepreneurship 101', tag: 'Business',
    subtitle: 'From an idea to a customer, a cost, a price, a record and a plan — a practical nine-lesson guide for small business and enterprise in Africa.',
    desc: 'Business and Entrepreneurship 101 — finding and testing an idea, costing and pricing, records and money control, customers and selling, suppliers, teams, financing and registration. Free PDF from Tube Media World University.',
    intro: 'A business is an organisation that sells something people need at a price. This course is nine practical lessons from an idea to a customer, a cost, a price, a record and a plan, for small business and enterprise in Africa.',
    lessons: ['What a business is', 'Finding and testing your idea', 'Costing and pricing', 'Records and money control', 'Customers, marketing and selling', 'Suppliers, stock and operations', 'Teams and work organisation', 'Financing and growth', 'Registration, licences, tax and your plan']
  }
];

const esc = (s) => String(s || '')
  .replace(/&(?!#?\w+;)/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const TOOLS = [
  ['tools/earnings-calculator.html', 'Earnings calculator'],
  ['tools/sponsorship-calculator.html', 'Brand deal calculator'],
  ['tools/engagement-calculator.html', 'Engagement rate'],
  ['tools/forex-risk-calculator.html', 'Forex risk calculator'],
  ['tools/tax-set-aside-calculator.html', 'Tax set-aside calculator'],
  ['tools/brand-deal-invoice.html', 'Brand deal invoice generator'],
  ['tools/rate-card.html', 'Creator rate card generator'],
  ['tools/media-kit.html', 'Creator media kit generator'],
  ['tools/pitch-email.html', 'Creator pitch email generator'],
  ['tools/pitch-tracker.html', 'Creator pitch tracker'],
  ['tools/contract-checklist.html', 'Brand deal checklist'],
  ['tools/content-calendar.html', 'Creator content calendar']
];
const GUIDES = [
  ['guides/creator-money-guide.html', 'Complete creator money guide'],
  ['guides/youtube-earnings-by-subscribers.html', 'Earnings by subscribers'],
  ['guides/youtube-rpm-by-niche.html', 'YouTube RPM by niche'],
  ['guides/tiktok-creator-rewards-payout.html', 'TikTok Creator Rewards'],
  ['guides/instagram-brand-deal-rates.html', 'Instagram brand deal rates'],
  ['guides/youtube-earnings-by-country.html', 'YouTube earnings by country']
];

const newsHtml = await readFile(path.join(ROOT, 'news.html'), 'utf8');
const coreHtml = await readFile(path.join(ROOT, 'guides.html'), 'utf8');
const cssVer = (newsHtml.match(/styles\.min\.css\?v=([0-9a-f]+)/) || [])[1] || '';
const jsVer = (coreHtml.match(/app-core\.min\.js\?v=([0-9a-f]+)/) || [])[1] || '';
const cssHref = '../css/styles.min.css' + (cssVer ? '?v=' + cssVer : '');
const jsHref = '../js/app-core.min.js' + (jsVer ? '?v=' + jsVer : '');

const page = (c) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(c.title)} — University Edition | Tube Media World University</title>
<meta name="description" content="${esc(c.desc)}">
<meta name="robots" content="index,follow,max-image-preview:large">
<meta name="theme-color" content="#0a0a0c">
<link rel="canonical" href="https://youtubemedia.com/world-university/${c.slug}.html">
<meta property="og:title" content="${esc(c.title)} — University Edition">
<meta property="og:description" content="${esc(c.desc)}">
<meta property="og:type" content="article">
<meta property="og:url" content="https://youtubemedia.com/world-university/${c.slug}.html">
<meta property="og:image" content="https://youtubemedia.com/images/og/tube-media.png">
<meta property="og:image:type" content="image/png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Tube Media — free creator money tools">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(c.title)} — University Edition">
<meta name="twitter:description" content="${esc(c.desc)}">
<meta name="twitter:image" content="https://youtubemedia.com/images/og/tube-media.png">
<link rel="icon" href="../favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="${cssHref}">
</head>
<body data-page="world-university">
<a class="skip-link" href="#main">Skip to content</a>
<header class="site-header">
  <div class="wrap header-inner">
    <a class="brand" href="../index.html"><span class="brand-mark" aria-hidden="true">TM</span><span class="brand-text">Tube<em>Media</em></span></a>
    <button class="nav-toggle" type="button" aria-expanded="false" aria-controls="site-nav"><span class="nav-toggle-bars" aria-hidden="true"></span><span class="sr-only">Menu</span></button>
    <nav class="site-nav" id="site-nav" aria-label="Main">
      <a href="../tools/earnings-calculator.html">Earnings</a>
      <a href="../tools/sponsorship-calculator.html">Brand deals</a>
      <a href="../tools/engagement-calculator.html">Engagement</a>
      <a href="../academy.html">University</a>
      <a href="index.html">World University</a>
      <a href="../guides.html">Guides</a>
      <a href="../about.html">About</a>
    </nav>
  </div>
  <div class="ticker" aria-hidden="true"><div class="ticker-track"><span>Free 101 · World University · ${esc(c.tag)} · No login · Free PDF ·</span><span>Free 101 · World University · ${esc(c.tag)} · No login · Free PDF ·</span></div></div>
</header>
<main id="main">
  <section class="page-hero">
    <div class="wrap">
      <nav class="crumbs" aria-label="Breadcrumb"><a href="../index.html">Home</a> <span aria-hidden="true">/</span> <a href="index.html">World University</a> <span aria-hidden="true">/</span> <span>${esc(c.title)}</span></nav>
      <span class="kicker">World University · ${esc(c.tag)} · Free</span>
      <h1>${esc(c.title)}</h1>
      <p class="lead">${c.subtitle}</p>
      <div class="hero-actions" style="margin-top:1.1rem">
        <a class="btn" href="${c.slug}.pdf">Download the PDF</a>
        <a class="btn btn--ghost" href="index.html#courses">All 19 subjects</a>
      </div>
      <p class="form-note">Free to download, print, copy and share. No login, no fee, no ads, no tracking.</p>
    </div>
  </section>
  <section class="section" style="padding-top:0">
    <div class="wrap">
      <div class="article">
        <h2>What this course is</h2>
        <p>${c.intro}</p>
        <h2>What's inside — ${c.lessons.length} lessons</h2>
        <ol>
${c.lessons.map((l) => '          <li><strong>' + esc(l) + '</strong></li>').join('\n')}
        </ol>
        <p>The full course is a free ${c.lessons.length}-lesson PDF — read it offline, print it, share it or teach from it. No login and no fee.</p>
        <div class="hero-actions" style="margin-top:1.2rem">
          <a class="btn" href="${c.slug}.pdf">Read or download the PDF</a>
          <a class="btn btn--ghost" href="index.html">More free 101 courses</a>
        </div>

        <h2>Use it with the creator tools</h2>
        <ul class="link-grid">
          <li><a href="financial-literacy-101.html">Financial Literacy 101</a></li>
          <li><a href="business-entrepreneurship-101.html">Business and Entrepreneurship 101</a></li>
          <li><a href="../tools/earnings-calculator.html">Earnings calculator</a></li>
          <li><a href="../tools/sponsorship-calculator.html">Brand deal calculator</a></li>
          <li><a href="../academy.html">Tube Media University</a></li>
          <li><a href="index.html">All World University courses</a></li>
        </ul>

        <h2>${esc(c.tag)} 101 questions</h2>
        <div class="faq">
          <details>
            <summary>Is ${esc(c.title)} free?</summary>
            <p>Yes — the whole course is a free PDF from Tube Media World University. Download it, print it, copy it and share it. There is no login, no fee, no ads and no tracking.</p>
          </details>
          <details>
            <summary>Do I need a teacher or a previous course?</summary>
            <p>No. It is written as a 101 — plain language, everyday examples and the arithmetic you already know. Read the lessons in order and use the list on this page as your checklist.</p>
          </details>
          <details>
            <summary>Can I read it offline?</summary>
            <p>Yes — download the PDF, print it or save it to a reader. Nothing on this page is stored on a server: the PDF is a plain file you keep.</p>
          </details>
          <details>
            <summary>Where does the course come from?</summary>
            <p>It is written for Tube Media World University — a free, open 101 series that starts from Africa, not from a footnote. See the <a href="index.html">full course list and the series notes</a>.</p>
          </details>
        </div>
      </div>
    </div>
  </section>
  <aside class="ad-slot wrap" aria-label="Advertisement">
    <span>Advertisement</span>
  </aside>
</main>
<footer class="site-footer">
  <div class="wrap footer-grid">
    <div>
      <a class="brand brand--footer" href="../index.html"><span class="brand-mark" aria-hidden="true">TM</span><span class="brand-text">Tube<em>Media</em></span></a>
      <p class="footer-blurb">Free creator money tools, plain-English guides and the free World University library.</p>
    </div>
    <nav class="footer-col" aria-label="Tools">
      <h2 class="footer-title">Tools</h2>
      ${TOOLS.map((r) => '<a href="../' + r[0] + '">' + r[1] + '</a>').join('\n      ')}
    </nav>
    <nav class="footer-col" aria-label="Guides">
      <h2 class="footer-title">Guides</h2>
      ${GUIDES.map((r) => '<a href="../' + r[0] + '">' + r[1] + '</a>').join('\n      ')}
    </nav>
    <nav class="footer-col" aria-label="Site">
      <h2 class="footer-title">Site</h2>
      <a href="../about.html">About</a>
      <a href="../contact.html">Contact</a>
      <a href="../answers.html">Answers</a>
      <a href="../resources.html">Resources</a>
      <a href="../tools/media-downloader.html">Media downloader</a>
      <a href="../sky/index.html">Sky</a>
      <a href="../love/index.html">Love</a>
      <a href="../market/index.html">Market</a>
      <a href="../forex/index.html">Forex</a>
      <a href="index.html">World University</a>
      <a href="../privacy.html">Privacy</a>
      <a href="../terms.html">Terms</a>
    </nav>
  </div>
  <div class="wrap footer-legal">
    <p>© ${new Date().getUTCFullYear()} Tube Media. Free, open, Africa-first education — no fee, no login. Tube Media is independent and is not affiliated with, endorsed by, or sponsored by YouTube, Google, TikTok or Instagram. All names are trademarks of their owners.</p>
  </div>
</footer>
<script type="application/ld+json">
${JSON.stringify({
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Article',
      headline: c.title + ' — University Edition',
      description: c.desc,
      author: { '@type': 'Organization', name: 'Tube Media' },
      publisher: { '@type': 'Organization', name: 'Tube Media' },
      datePublished: '2026-12-01',
      dateModified: new Date().toISOString().slice(0, 10),
      mainEntityOfPage: 'https://youtubemedia.com/world-university/' + c.slug + '.html',
      isPartOf: { '@type': 'Course', name: 'World University — Free 101 Series', url: 'https://youtubemedia.com/world-university/' }
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://youtubemedia.com/' },
        { '@type': 'ListItem', position: 2, name: 'World University', item: 'https://youtubemedia.com/world-university/' },
        { '@type': 'ListItem', position: 3, name: c.title, item: 'https://youtubemedia.com/world-university/' + c.slug + '.html' }
      ]
    }
  ]
})}
</script>
<script src="${jsHref}" defer></script>
</body>
</html>
`;

let wrote = 0;
for (const c of COURSES) {
  const file = path.join(ROOT, 'world-university', c.slug + '.html');
  const next = page(c);
  let old = '';
  try { old = await readFile(file, 'utf8'); } catch (e) { old = ''; }
  if (old !== next) {
    await writeFile(file, next, 'utf8');
    wrote += 1;
    console.log('[editions] wrote world-university/' + c.slug + '.html');
  }
}
console.log('[editions] ' + wrote + ' of ' + COURSES.length + ' course pages written');

/* add the new URLs to the sitemap if they are missing */
const smFile = path.join(ROOT, 'sitemap.xml');
let sm = await readFile(smFile, 'utf8');
const today = new Date().toISOString().slice(0, 10);
let added = 0;
for (const c of COURSES) {
  const loc = SITE + '/world-university/' + c.slug + '.html';
  if (sm.indexOf('<loc>' + loc + '</loc>') > -1) continue;
  const block = '  <url>\n    <loc>' + loc + '</loc>\n    <lastmod>' + today + '</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.8</priority>\n  </url>\n';
  sm = sm.replace('</urlset>', block + '</urlset>');
  added += 1;
}
if (added) {
  await writeFile(smFile, sm, 'utf8');
  console.log('[editions] added ' + added + ' course pages to the sitemap');
}

/* link the course pages from the World University index (once) */
const idxFile = path.join(ROOT, 'world-university', 'index.html');
let idx = await readFile(idxFile, 'utf8');
if (idx.indexOf('<!-- editions:start -->') < 0 && idx.indexOf('<footer class="site-footer"') > -1) {
  const links = COURSES.map((c) => '          <li><a href="' + c.slug + '.html">' + esc(c.title) + '</a></li>').join('\n');
  const block = '<!-- editions:start -->\n  <section class="section">\n    <div class="wrap">\n      <div class="article">\n        <h2>Read any course online</h2>\n        <p>Every 101 PDF has a page here with what it covers, its lessons and a download link — so you can read it on a phone before you download.</p>\n        <ul class="link-grid">\n' + links + '\n        </ul>\n      </div>\n    </div>\n  </section>\n  <!-- editions:end -->\n  ';
  idx = idx.replace('<footer class="site-footer"', block + '<footer class="site-footer"');
  await writeFile(idxFile, idx, 'utf8');
  console.log('[editions] linked the course pages from world-university/index.html');
}
