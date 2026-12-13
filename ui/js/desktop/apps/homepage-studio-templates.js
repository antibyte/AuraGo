/* The catalogue contains recipes for ordinary, independent builder pages.
   Images are local WebP files, embedded once selected. No template runtime
   or external resources are needed when the resulting site is exported. */
(function () {
    'use strict';
    const B = window.HomepageStudioBlocks;
    const entries = [
        // ID, brand, collection, paper, ink, accent, display face, body face, content width
        ['haus', 'LINIE / 04', 'design', 'f4f2e9', '232820', '344539', 4, 4, 1280],
        ['miso', 'MISO CLUB', 'food', 'ffeece', '281515', 'bc2117', 7, 4, 1170],
        ['fjord', 'Fjordlys', 'living', '102e2a', 'f9f7e9', 'f2cc91', 1, 4, 1180],
        ['flux', 'Stacklab', 'products', 'f2f7ff', '121e44', '144be2', 4, 0, 1150],
        ['flora', 'Flora No. 7', 'design', '3b172d', 'fff3e5', 'ffbbac', 5, 4, 1120],
        ['velo', 'VÉLO  •  06', 'living', 'f5f4ec', '161d20', 'fa4d1f', 7, 4, 1280],
        ['orbit', 'Mini Orbit', 'community', '22205f', 'fff7d9', 'ffcf4f', 6, 6, 1140],
        ['neroli', 'N É R O L I', 'products', 'fff6e3', '4b2f19', '8b421a', 1, 4, 1080],
        ['jazz', 'BLUE HOUR', 'culture', '13131c', 'ffeacd', 'ff8252', 1, 4, 1200],
        ['press', 'OFFSET / 03', 'design', 'f3f0e2', '181913', '203eb5', 4, 3, 1250],
        ['paws', 'Pippa & Co.', 'community', 'fff9eb', '23372e', '175a42', 6, 0, 1120],
        ['wedding', 'Alma & Luca', 'culture', 'f7f5eb', '364539', '495d40', 5, 1, 1080],
        ['sound', 'N O T E  /  1', 'products', '101523', 'f8fbff', '88dfff', 4, 4, 1200],
        ['crumb', 'Kruste', 'food', 'f3e8cd', '3c2518', '75361a', 1, 4, 1180],
        ['ocean', 'KELP  /  LAB', 'community', 'e4f6ed', '0c3737', '086958', 4, 4, 1270],
        ['portrait', 'Mara Voss', 'design', 'faf9f7', '171717', '292827', 1, 4, 1280],
        ['yoga', 'Sola Studio', 'living', 'fbf5eb', '483e2b', '824633', 5, 4, 1080],
        ['pulse', 'PHASE_09', 'culture', '0a120e', 'f4ffe4', 'baff35', 7, 3, 1280],
        ['form', 'FORM + RAUM', 'products', 'f5dc8c', '092860', '092860', 4, 4, 1190],
        ['clay', 'Ton & Licht', 'design', 'f9f5eb', '322c22', '9e4226', 1, 4, 1190]
    ].map(([id, name, category, paper, ink, accent, headingFont, font, width]) => ({
        id, name, category, style: { paper:'#' + paper, ink:'#' + ink, accent:'#' + accent, headingFont, font, width }
    }));

    function build(entry, label, lang, images) {
        const { id, name, style } = entry;
        const templateLabel = key => label('tpl_' + key);
        const topic = templateLabel(id), headline = templateLabel(id + '_title'), intro = templateLabel(id + '_text'), alt = templateLabel(id + '_alt');
        const email = 'hello@' + id + '.example';
        const mail = 'mailto:' + email;
        const page = Object.assign(B.newPage('', label, lang), style, { title:name + ' — ' + topic, description:intro });
        const { paper, ink, accent } = page;
        const make = (type, options) => Object.assign(B.makeBlock(type,label),options);
        const add = (...blocks) => page.blocks.push(...blocks);
        const heading = (title, options = {}) => make('heading',{ title, ...options });
        const text = (value, options = {}) => make('text',{ text:value, ...options });
        const line = () => make('divider',{ pad:0 });
        const photo = (options = {}) => make('image',{ src:images[id], alt, caption:'', pad:0, ...options });
        const button = (caption, options = {}) => make('button',{ label:caption + ' ↗', href:mail, ...options });
        const row = (a,b,ratio = 50,opts = {}) => make('columns',{ cols:[a,b], pad:32,
            design:{ ratio, gap:38, valign:'middle', mobilePad:18 }, ...opts });
        const italic = (b, key = 'title') => {
            const start = b[key].lastIndexOf(' ') + 1;
            B.mark(b,key,start,b[key].length,'italic');
            return b;
        };
        // Keep long translated words inside narrow hero columns.
        function display(title, size, mobile = 43, heading = 'h1') {
            const longest = Math.max(1,...title.split(/\s+/).map(s => Array.from(s).length));
            const factor = /^(zh|ja)$/.test(lang) ? .98 : .59;
            const fit = (px, available) => Math.max(24, Math.min(px, Math.floor(available / (longest * factor))));
            return { heading, headingSize:fit(size,size > 100 ? 800 : 450), tabletSize:fit(Math.round(size * .66),304),
                mobileSize:fit(mobile,265), lineHeight:104 };
        }
        function nav(link, extra = {}) {
            add(make('nav',{ title:name, pad:21, links:[{ label:link, href:'#info' }],
                label:label('contact') + ' ↗', href:'#contact', ...extra }));
        }
        function hero(eyebrow, action, size, design, options = {}) {
            return make('hero',{ eyebrow, title:headline, text:intro, label:action + ' →', href:'#info',
                src:images[id], alt, pad:42, design:{ ...display(headline,size),gap:26, ...design }, ...options });
        }
        function cover(brow, action, size, options = {}, design = {}) {
            return hero(brow, action, size, { layout:'cover', shade:24, mobilePad:54, ...design }, { pad:74, ...options });
        }
        function headlineBlock(size, align = 'left', options = {}) {
            return heading(headline,{ align, pad:38, design:{ ...display(headline,size,49),mobilePad:24 }, ...options });
        }
        function section(title, options = {}) {
            return heading(title,{ anchor:'info', pad:40, design:{mobileSize:32,mobilePad:26}, ...options });
        }
        function introRow(title, ratio, copy = intro) {
            return row([section(title,{design:{mobileSize:32,mobilePad:0}})],
                [text(copy,{size:21,design:{mobilePad:0}})],ratio,
                {design:{ratio,gap:16,valign:'middle',mobilePad:30}});
        }
        function figures(items, options = {}) {
            return make('thirds',{ pad:24, cols:items.map(([value,caption]) => [make('stat',{value,text:caption,pad:18})]),
                design:{gap:10,mobilePad:12}, ...options });
        }
        function list(items, cta = label('tpl_ask')) {
            for (const [title,value] of items) {
                add(line(), row([heading(title,{ pad:6,design:{heading:'h3',mobileSize:26} })],
                    [button(value + '   ·   ' + cta,{ pad:6,align:'right',design:{cta:'plain'} })],
                    54,{pad:20,design:{gap:8,valign:'middle',mobilePad:12}}));
            }
        }
        function cards(items, cta, opts = {}) {
            return make('thirds',{pad:28, design:{gap:18,valign:'stretch'}, cols:items.map(([title,value,body]) => [
                make('price',{title,value,text:body,label:cta + ' ↗',href:mail, pad:30,
                    design:{cta:'outline',inset:20,tabletSize:20,mobilePad:24}, ...opts})
            ])});
        }
        function end(title, action = label('tpl_ask'), align = 'left', options = {}) {
            add(make('banner',{title,label:action + ' ↗',href:mail,pad:52,align,anchor:'contact',
                design:{cta:'pill',mobileSize:32,mobilePad:32}, ...options }));
        }
        function caption(value) { return text(value,{ size:14, pad:16 }); }
        switch (id) {
            case 'haus':
                nav(label('tpl_work'));
                add(line(), headlineBlock(116), photo({design:{crop:'wide',focal:51},caption:'01   /   Casa Pina    ·    Girona    ·    2026'}),
                    introRow(label('tpl_work'),37));
                list([['Casa Pina','Girona · 2026'],['Hof 08','Basel · 2025'],['Villa Nera','Lugano · 2024']]);
                end(name, label('contact'),'left',{bg:ink,fg:paper});
                break;
            case 'miso':
                nav(label('tpl_menu'),{bg:ink,fg:paper});
                add(hero('OSAKA   /   BERLIN',label('tpl_menu'),96,{ratio:44,cta:'pill',crop:'square'},{pad:30}),
                    section(label('tpl_menu'),{bg:ink,fg:paper}));
                list([['01   Gyoza · Shiso','8 €'],['02   Udon · Miso','14 €'],['03   Matcha · Mochi','6 €']],label('tpl_order'));
                end('18:00  —  23:00',label('tpl_book'),'center');
                break;
            case 'fjord':
                nav(label('tpl_stay'));
                add(italic(cover('61° 07′ N   ·   SOGNEFJORD',label('tpl_stay'),96,{}, {cta:'outline',shade:24,focalX:79})),
                    introRow(label('tpl_stay'),60,'01   /   Aurland, Norge'),
                    figures([['2+1','Fjordlys'],['48 m²','Lodge 01'],['160 €','15:00 – 11:00']],{bg:'#1d403a'}));
                end('Fjordlys  /  Aurland', label('tpl_book'),'center',{accent:false,design:{cta:'pill'}});
                break;
            case 'flux':
                nav(label('tpl_plans'));
                add(hero('STACKLAB     /     V.2.0',label('tpl_plans'),79,{cta:'solid',ratio:51,gap:44},{radius:24}),
                    section(label('tpl_plans'),{align:'center'}),
                    cards([['Solo','0 €','1 GB  /  1 API'],['Pro','24 €','80 GB  /  10 API'],['Studio','79 €','1 TB  /  50 API']], label('tpl_start'),{bg:'#ffffff',radius:18}));
                end(label('tpl_ask'),label('contact'),'center',{bg:'#111f47',fg:'#ffffff'});
                break;
            case 'flora':
                nav(label('tpl_collection'));
                add(italic(hero('PARIS    ·    XIᵉ',label('tpl_collection'),84,{gap:56,ratio:51,cta:'plain',crop:'portrait'},
                    {reverse:true,pad:22})), line(), section(label('tpl_collection'),{align:'center'}),
                    figures([['S','Fleur · 35 €'],['M','Jardin · 59 €'],['L','Grand Amour · 95 €']]));
                end(name,label('tpl_order'),'center',{bg:'#ffcabd',fg:paper});
                break;
            case 'velo': {
                nav(label('tpl_rides'));
                const cycling = cover('CÔTE D’AZUR   /   06:30',label('tpl_rides'),106,{pad:46},{shade:35,focalX:77,mobilePad:35});
                B.mark(cycling,'title',0,headline.length,'italic');
                add(cycling,section(label('tpl_rides'),{bg:accent,fg:'#141414'}));
                list([['Nice → Èze','32 km'],['Nice → Menton','68 km'],['Col de Turini','112 km']], label('tpl_join'));
                end(name,label('tpl_join'),'left',{bg:ink,fg:paper});
                break;
            }
            case 'orbit':
                nav(label('tpl_program'));
                add(hero('★    MINI ORBIT    /    06 – 12',label('tpl_program'),73,{ratio:48,cta:'pill',crop:'square',gap:24},{radius:40}),
                    section(label('tpl_program'),{align:'center',bg:ink,fg:paper}),
                    cards([['01','09:00','Apollo 11'],['02','11:30','Mars Express'],['03','14:00','Voyager 2']],label('tpl_join'),{bg:'#343077',fg:'#fff9cf',radius:26}));
                end('Mini Orbit  ★  12.06.',label('tpl_join'),'center');
                break;
            case 'neroli':
                nav(label('tpl_collection'));
                add(line(), row([photo({design:{crop:'portrait'}})],[caption('BOTANICA   /   01'),italic(headlineBlock(75,'left',{pad:4})),
                    text(intro,{pad:26}),button(label('tpl_collection'),{href:'#info',design:{cta:'outline'}})],47,
                    {design:{valign:'middle',ratio:47,gap:64,stack:'reverse'}}),section(label('tpl_collection')));
                list([['Citrus 01','30 ml · 38 €'],['Neroli 02','50 ml · 44 €'],['Sole 03','100 ml · 29 €']],label('tpl_order'));
                end(name,label('tpl_order'),'center');
                break;
            case 'jazz':
                nav(label('tpl_program'));
                add(cover('LIVE   /   22.05.2027   /   KÖLN',label('tpl_program'),108,{pad:86},{cta:'plain',shade:23,focalX:76}),
                    section(label('tpl_program'),{fg:accent}),line(),
                    figures([['19:00','Mina Sol'],['21:00','Leo Brass Trio'],['23:00','Blue Hour Jam']]),line());
                end('Blue Hour  /  22 €',label('tpl_book'),'left',{accent:false,design:{cta:'outline'}});
                break;
            case 'press':
                nav(label('tpl_work'),{bg:accent,fg:paper});
                add(row([headlineBlock(86,'left',{pad:12}),text(intro,{pad:25}),button(label('tpl_work'),{href:'#info',design:{cta:'plain'}})],
                    [photo({design:{crop:'square'}})],47,{design:{ratio:46,gap:14,valign:'middle'}}),line(),
                    section(label('tpl_work')),text('01    /    Rotor    2026\n02    /    Sonar    2025\n03    /    Kiosk    2024',{size:26,pad:38}));
                end(name,label('tpl_ask'),'left',{bg:'#fa5826',fg:'#161612'});
                break;
            case 'paws':
                nav(label('tpl_join'));
                add(hero('PIPPA & CO.   ·   HAMBURG',label('tpl_join'),71,{ratio:54,cta:'pill',gap:32,crop:'square'},
                    {pad:38,reverse:true,radius:66}),section(label('tpl_join'),{align:'center'}),
                    row([heading('Pippa  /  03',{pad:12}),text('12 kg   ·   36 cm')],[button(label('tpl_visit'),{align:'center',design:{cta:'pill'}})],55,
                        {bg:'#f3dfb2',design:{gap:8,valign:'middle'}}));
                end('Pippa & Co.  /  Hamburg', label('tpl_ask'),'center');
                break;
            case 'wedding':
                nav(label('tpl_program'),{pad:16});
                add(italic(cover('14   /   08   /   2027',label('tpl_program'),92,{align:'center',pad:88},{shade:37,cta:'outline'})),
                    section(label('tpl_program'),{align:'center'}),line(),figures([['15:00','Villa Oliva'],['17:00','Aperitivo'],['20:00','Cena & Festa']]));
                end('Alma & Luca   ·   Lucca',label('tpl_reply'),'center',{accent:false,design:{cta:'pill'}});
                break;
            case 'sound':
                nav(label('tpl_specs'));
                add(hero('N—01     /     TITANIUM',label('tpl_specs'),82,{ratio:45,gap:38,cta:'outline',crop:'square',tracking:-2},{pad:26}),
                    line(),section(label('tpl_specs'),{fg:accent}),figures([['42 mm','Ø'],['278 g','N—01'],['48 h','USB-C']]));
                end('N—01   /   249 €',label('tpl_order'));
                break;
            case 'crumb':
                nav(label('tpl_menu'));
                add(italic(hero('06:30 — 14:00   ·   WIEN',label('tpl_menu'),83,{ratio:54,cta:'pill',crop:'landscape',gap:48},{reverse:true,pad:60})),
                    section(label('tpl_menu'),{bg:ink,fg:paper,align:'center'}));
                list([['Campagne','750 g · 6 €'],['Focaccia','450 g · 5 €'],['Brioche','350 g · 4 €']],label('tpl_order'));
                end('Kruste  /  1070 Wien',label('tpl_order'),'left',{accent:false});
                break;
            case 'ocean':
                nav(label('tpl_work'));
                add(cover('ATLANTIC    /     38° 44′ N',label('tpl_work'),88,{pad:65},{cta:'pill',shade:18}),
                    section(label('tpl_work')),figures([['01','Peniche'],['02','Nazaré'],['03','Berlengas']],{bg:'#bfe7d7'}),
                    row([heading('Kelp Lab  /  Portugal')],[text('39° 21′ N   ·   9° 30′ W',{align:'right',size:19})]));
                end(label('tpl_join'),label('contact'));
                break;
            case 'portrait':
                nav(label('tpl_work'));
                add(line(),italic(headlineBlock(112,'center')),photo({caption:'01     /     Alma, Porto  ·  35 mm', design:{crop:'wide',focal:38}}),
                    introRow(label('tpl_work'),40),line());
                list([['Alma','Porto · 2026'],['Inês','Faro · 2025'],['Vera','Lisboa · 2024']]);
                end('Mara Voss', label('tpl_book'),'left',{accent:false,design:{cta:'outline'}});
                break;
            case 'yoga':
                nav(label('tpl_program'));
                add(italic(headlineBlock(89,'center',{pad:26})),photo({design:{crop:'wide',focal:59}}),
                    introRow(label('tpl_program'),36));
                list([['Hatha','08:00'],['Vinyasa','12:00'],['Yin','18:30']],label('tpl_book'));
                end(name,label('tpl_join'),'center');
                break;
            case 'pulse':
                nav(label('tpl_program'),{bg:accent,fg:paper,pad:16});
                add(cover('09.09.2027   /   LEIPZIG   /   HALLE 2',label('tpl_program'),122,{pad:92},{shade:30}),
                    section(label('tpl_program'),{fg:accent}));
                list([['21:00    VALE','A1'],['23:00    ARCTIC FM','B2'],['01:00    CIRCUIT 9','C3']],label('tpl_book'));
                end('PHASE_09  /  32 €',label('tpl_book'));
                break;
            case 'form':
                nav(label('tpl_collection'));
                add(line(),hero('Nº 04    /    KØBENHAVN',label('tpl_collection'),89,{ratio:51,cta:'solid',gap:44,crop:'square'},
                    {pad:26,reverse:true}),line(),section(label('tpl_collection'),{bg:ink,fg:paper}),
                    figures([['04','LOOP   /   649 €'],['05','FOLD   /   519 €'],['06','ARC   /   795 €']]));
                end('FORM + RAUM',label('tpl_order'),'left',{accent:false,design:{cta:'outline'}});
                break;
            case 'clay':
                nav(label('tpl_program'));
                add(italic(hero('LEIPZIG    /    PLAGWITZ',label('tpl_program'),86,{ratio:47,cta:'pill',crop:'square',gap:28},{pad:32})),
                    make('split',{anchor:'info',title:label('tpl_program'), text:'17.04. – 18.04.   /   10:00 – 14:00\n08.05. – 09.05.   /   10:00 – 14:00',
                        src:images.wheel,alt:label('tpl_wheel'),bg:'#efe8d8',pad:56,design:{crop:'landscape',gap:48,mobileSize:34}}));
                end('Ton & Licht  /  165 €',label('tpl_book'),'center');
                break;
            default: throw new Error('Unknown template');
        }
        add(make('footer',{ text:'© ' + name,label:email,href:mail,pad:24 }));
        // Condensed display faces need more space, especially in small section headings.
        if (page.headingFont === 7) B.walk(page, block => {
            const level = B.heading(block);
            if (level) (block.design ||= {}).tracking = level === 'h1' ? 3 : 2;
        });
        return page;
    }

    window.HomepageStudioTemplates = { entries, build };
})();
