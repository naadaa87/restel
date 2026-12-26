import {
  themes,
  places,
  programs,
  articles,
  sessionMap,
  plans,
  picks,
} from "./catalog.js";

export function createExperience({
  route,
  slug = "",
  partners = [],
  search = "",
}) {
  let root, main, panel, gallery, booking, player, activeRoom;
  const params = new URLSearchParams(search);
  const q = (selector, el = root) => el.querySelector(selector);
  const all = (selector, el = root) => [...el.querySelectorAll(selector)];
  const icon = (type) =>
    '<svg class="ico" aria-hidden="true"><use href="#i-' + type + '"/></svg>';
  const asset = (id) =>
    (["hall", "mats", "terrace", "amenities"].includes(id)
      ? "/images/sinchon/"
      : "/restel/images/") +
    id +
    ".webp";
  const won = (amount) => amount.toLocaleString("ko-KR") + "원";
  const ordinal = (n) => String(n).padStart(2, "0");
  function gestures(target, fn) {
    let start;
    target.addEventListener(
      "touchstart",
      (e) => {
        start = e.touches.length === 1 ? e.touches[0] : null;
      },
      { passive: true },
    );
    target.addEventListener(
      "touchend",
      (e) => {
        if (!start || e.touches.length) return;
        const x = start.clientX - e.changedTouches[0].clientX;
        const y = start.clientY - e.changedTouches[0].clientY;
        if (Math.abs(x) > 44 && Math.abs(x) > Math.abs(y) * 1.7)
          fn(Math.sign(x));
        start = null;
      },
      { passive: true },
    );
  }
  const room = (id) => places.find((p) => p.id === id),
    prog = (id) => programs.find((p) => p.id === id);
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
  const img = (id, alt = "", eager = false) =>
    `<img src="${asset(id)}" alt="${esc(alt)}" ${eager ? "" : 'loading="lazy"'}>`;
  const closeButton = `<button class="close" aria-label="닫기" autofocus>${icon("close")}</button>`;
  const interval = (m) => (m % 60 === 0 ? m / 60 + "시간" : m + "분");
  const caption = (en, title, lead = "") =>
    `<div class="title"><div class="over">${en}</div><h1>${title}</h1>${lead ? `<p>${lead}</p>` : ""}</div>`;
  const heading = (name, url, label = "전체 보기") =>
    `<div class="heading"><h2>${name}</h2><a href="/${url}" class="under">${label}</a></div>`;
  const status = (p) =>
    p.live ? "직영 · 예약 요청 가능" : "공간 예시 · 예약 불가";
  const empty = (title, msg, action) =>
    `<div class="empty">${icon("flower")}<h3>${title}</h3><p>${msg}</p>${action}</div>`;
  let notice;
  function toast(str) {
    let el = q("#toast");
    el.textContent = str;
    el.classList.add("show");
    clearTimeout(notice);
    notice = setTimeout(() => el.classList.remove("show"), 2500);
  }
  let saved = [];
  const saveBtn = (key) =>
    `<button class="save icbtn" aria-label="저장" data-save="${key}">${icon("heart")}</button>`;
  function syncSaved() {
    all("[data-save]").forEach((b) => {
      const on = saved.includes(b.dataset.save);
      b.setAttribute("aria-pressed", on);
      b.setAttribute("aria-label", on ? "저장 취소" : "저장하기");
    });
    const dot = document.querySelector("[data-saves-dot]");
    if (dot) dot.hidden = !saved.length;
  }
  function toggleSaved(k) {
    const has = saved.includes(k);
    saved = has ? saved.filter((v) => v !== k) : [k, ...saved];
    let msg = has ? "저장 목록에서 지웠습니다." : "이 기기에 저장했습니다.";
    try {
      localStorage.setItem("restel.collection.2", JSON.stringify(saved));
    } catch {
      msg = "현재 창에서만 저장 목록이 유지됩니다.";
    }
    if (route === "saved") {
      main.innerHTML = shelf();
      syncSaved();
    } else syncSaved();
    toast(msg);
  }
  const guestLimit = partners.reduce(
    (n, partner) => Math.max(n, Math.min(99, partner.max || 0)),
    6,
  );
  const fields = [
    [
      "pin",
      "지역",
      [
        "어디든",
        "서울",
        "경기",
        "강원",
        "부산",
        "제주",
        ...new Set(
          partners
            .map((p) => p.region)
            .filter(
              (v) => v && !["서울", "경기", "강원", "부산", "제주"].includes(v),
            ),
        ),
      ],
    ],
    ["flower", "쉼의 테마", ["모든 테마", ...themes]],
    [
      "time",
      "이용 시간",
      ["시간 선택", "1시간 이내", "1시간 초과 2시간 이하", "2시간 초과"],
    ],
    [
      "users",
      "인원",
      [
        "인원 선택",
        ...Array.from({ length: guestLimit }, (_, i) => i + 1 + "명"),
      ],
    ],
  ];
  let filter = [0, 0, 0, 0],
    onlyLive = false,
    keyword = "",
    tabFilter = 0,
    scene = 0;
  const searchbox = () => `<div class="finder">
 ${fields.map(([ic, lb, options], i) => `<button class="rt-field${filter[i] ? " has-choice" : ""}" aria-haspopup="dialog" data-field="${i}">${icon(ic)}<span><small>${lb}</small><b>${i === 2 && filter[i] === 2 ? "1~2시간" : options[filter[i]]}</b></span>${icon("next")}</button>`).join("")}
 <button class="rt-btn search" data-search>${icon("search")}<span>공간 찾기</span></button></div>`;
  function matchesTime(minutes) {
    return [true, minutes <= 60, minutes > 60 && minutes <= 120, minutes > 120][
      filter[2]
    ];
  }
  const normalized = (text) => text.toLowerCase().replace(/[\s-]/g, "");
  function programTerms(p) {
    const plan = plans[sessionMap.indexOf(p.id)];
    return [p.name, p.sub, plan?.name, plan?.title, plan?.code].join(" ");
  }
  function matchRoom(p) {
    const [loc, theme, , n] = filter;
    if (
      (onlyLive && !p.live) ||
      (loc && p.region !== fields[0][2][loc]) ||
      (theme && !p.themes.includes(theme - 1)) ||
      n > p.max
    )
      return false;
    const ok = p.programs
      .map(prog)
      .filter((x) => matchesTime(x.minutes) && !(n === 1 && x.id === "krest"));
    const text = [
      p.name,
      p.kind,
      p.region,
      p.area,
      p.intro,
      ...p.kit,
      ...p.themes.map((t) => themes[t]),
      ...ok.map(programTerms),
    ].join(" ");
    return ok.length > 0 && normalized(text).includes(normalized(keyword));
  }
  function cards(list, fn) {
    return `<div class="rt-grid">${list.map(fn).join("")}</div>`;
  }
  function livePath() {
    if (route !== "spaces") return "/spaces/sinchon";
    const code =
      plans[sessionMap.indexOf(venueSession(room("sinchon")).id)].code;
    return (
      "/spaces/sinchon?session=" +
      code +
      (filter[3] ? "&people=" + filter[3] : "")
    );
  }
  function venueSession(p) {
    const options = p.programs
      .map(prog)
      .filter(
        (z) => matchesTime(z.minutes) && !(z.id === "krest" && filter[3] === 1),
      );
    const word = normalized(keyword);
    return (
      (word &&
        options.find((z) => normalized(programTerms(z)).includes(word))) ||
      options.find((z) => z.theme === filter[1] - 1) ||
      options[0] ||
      prog(p.programs[0])
    );
  }
  function venueRate(p) {
    if (
      route !== "spaces" ||
      (!filter[1] && !filter[2] && !filter[3] && !keyword)
    )
      return "평일 2인 " + won(plans[0].rates[0]) + "부터";
    const session = plans[sessionMap.indexOf(venueSession(p).id)];
    const count = filter[3] || session.base;
    return (
      session.time +
      " · 평일 " +
      count +
      "인 " +
      won(estimate(session, 0, count))
    );
  }
  // Only use published inventory. No private contact or availability data is sent to cards.
  function partnerOffers(p) {
    const query = normalized(keyword);
    const venue = normalized(
      [
        p.name,
        p.region,
        p.district,
        p.intro,
        ...p.themes.map((i) => themes[i]),
      ].join(" "),
    );
    return p.sessions.filter(
      (s) =>
        matchesTime(s.minutes) &&
        s.max >= filter[3] &&
        (venue.includes(query) ||
          normalized(s.name + " " + s.code).includes(query)),
    );
  }
  function partnerCard(p) {
    const offers = partnerOffers(p);
    const people = filter[3];
    const total = (s) =>
      s.pp
        ? s.weekday * (people || 1)
        : s.weekday + Math.max(0, people - s.base) * s.extra;
    const offer =
      offers
        .filter((s) => s.weekday > 0)
        .sort((a, b) => total(a) - total(b))[0] || offers[0];
    let price = "이용권과 요금 보기";
    if (offer?.weekday > 0) {
      const count = people || (offer.pp ? 1 : offer.base);
      price =
        interval(offer.minutes) +
        " · 평일 " +
        count +
        "인 " +
        won(total(offer));
    }
    const query = new URLSearchParams();
    if (offer) query.set("session", offer.code);
    if (people) query.set("people", String(people));
    const slug = encodeURIComponent(p.slug);
    return {
      path: "/spaces/" + slug + (query.size ? "?" + query : ""),
      key: "partner/" + slug,
      images: p.photos,
      label: "입점 공간",
      price,
      location: p.district || p.region,
      kind: "최대 " + p.max + "인",
    };
  }
  function tile(p) {
    const card = p.partner
      ? partnerCard(p)
      : {
          path: p.live ? livePath() : "/inspiration/" + p.id,
          key: "space/" + p.id,
          images: p.images.slice(0, 4).map(asset),
          label: p.live ? "직영점" : "공간 예시",
          location: p.region + " " + p.area,
          kind: p.kind,
          price: p.live
            ? venueRate(p)
            : prog(p.programs[0]).name +
              " · " +
              interval(prog(p.programs[0]).minutes),
        };
    const { images, key, label } = card;
    const name = esc(p.name);
    const controls =
      images.length < 2
        ? ""
        : `
      <div class="card-photos" data-pictures="${esc(JSON.stringify(images))}">
        <button type="button" data-turn="-1" aria-label="${name} 이전 사진">${icon("next")}</button>
        <div class="card-dots" aria-hidden="true">${images.map((_, i) => `<span class="${i ? "" : "lit"}"></span>`).join("")}</div>
        <button type="button" data-turn="1" aria-label="${name} 다음 사진">${icon("next")}</button>
        <span class="sr-only" aria-live="polite"></span>
      </div>`;
    return `<article class="rt-card venue">
      <a href="${esc(card.path)}">
        <div class="crop ${p.partner ? "" : p.id}">
          <img src="${esc(images[0] || "/brand/symbol-teal.svg")}" class="${images.length ? "venue-photo" : "rt-missing"}" alt="${name}" loading="lazy">
          <span class="flag ${p.live ? "direct" : ""}">${label}</span>
        </div>
        <div class="meta">${esc(card.location)} <i></i> ${esc(card.kind)}</div>
        <h3>${name}</h3><p>${esc(p.intro)}</p>
        <div class="price">${esc(card.price)}</div>
      </a>
      ${controls}${saveBtn(key)}
    </article>`;
  }
  function turnPhoto(button) {
    const group = button.closest(".card-photos");
    const photos = JSON.parse(group.dataset.pictures);
    const dots = all(".card-dots span", group);
    const current = dots.findIndex((el) => el.classList.contains("lit"));
    const next =
      (current + Number(button.dataset.turn) + photos.length) % photos.length;
    const image = q(".venue-photo", group.closest(".venue"));
    image.src = photos[next];
    dots[current].classList.remove("lit");
    dots[next].classList.add("lit");
    q(".sr-only", group).textContent =
      image.alt + " 사진 " + (next + 1) + " / " + photos.length;
  }
  function programCard(p) {
    return `<article class="rt-card">
 <a href="/programs/${p.id}"><div class="crop ${p.id}">${img(p.image, p.name)}<span class="flag">${p.minutes}분</span></div><div class="meta">${themes[p.theme]} <i></i> ${p.room.kind}</div><h3>${p.name}</h3><p>${p.sub}</p></a>${saveBtn("program/" + p.id)}</article>`;
  }
  function articleCard([id, title, kind, photo, sub]) {
    return `<article class="rt-card story"><a href="/stories/${id}"><div class="crop ${id}">${img(photo, title)}</div><div class="meta">${kind}</div><h3>${title}</h3><p>${sub}</p></a>${saveBtn("read/" + id)}</article>`;
  }
  const themeIcons = ["grid", "moon", "breeze", "flower", "leaf"];
  function tabs() {
    return `<div class="rt-tabs" aria-label="쉼 테마 선택">${["전체", ...themes].map((t, i) => `<button data-tab="${i}" aria-pressed="${i === tabFilter}">${icon(themeIcons[i])}${t}</button>`).join("")}</div>`;
  }
  const picksByTheme = () =>
    [
      ["sinchon", "pine", "coast"],
      ["sinchon", "library", "vinyl"],
      ["coast", "vinyl", "dusk"],
      ["pine", "tea", "scent"],
      ["garden", "scent", "tea"],
    ][tabFilter].map(room);
  function selectedSpaces() {
    const choices = picksByTheme();
    const real = partners.filter(
      (r) => !tabFilter || r.themes.includes(tabFilter - 1),
    );
    // Keep the flagship visible in every relevant category, even before the first partner joins.
    const examples = choices.filter((r) => !r.live);
    return [room("sinchon"), ...real, ...examples].slice(0, 3);
  }
  const selectedPrograms = () =>
    programs.filter((p) => !tabFilter || p.theme === tabFilter - 1);
  const slides = () => `<section class="rt-hero" aria-label="에디터가 고른 쉼">
 <div class="hero-pics">${picks.map(([pic, , , , alt], i) => `<img src="${asset(pic)}" class="slide s${i} ${i === scene ? "active" : ""}" aria-hidden="${i !== scene}" alt="${alt}" fetchpriority="${i ? "low" : "high"}">`).join("")}</div>
 <div class="shell hero-inner">
  <div class="hero-text" aria-live="polite">${heroWords()}</div>
  <div class="slide-bar"><span class="current">${ordinal(scene + 1)}</span><div class="meter"><b style="transform:translateX(${100 * scene}%)"></b></div><span>03</span>
  <button class="circle prev" data-scene="-1" aria-label="이전 장면">${icon("next")}</button>
  <button class="circle" data-scene="1" aria-label="다음 장면">${icon("next")}</button></div>
 </div>
</section>`;
  function heroWords() {
    const [, title, sub, id] = picks[scene];
    return `<div class="over">${icon("sun")} RESTEL PICKS</div><h1>${title}</h1><p>${sub}</p><a class="under more-program" href="/programs/${id}">프로그램 보기${icon("next")}</a><a class="under quick" href="/spaces/sinchon">신촌점 예약</a>`;
  }
  function changeScene(by) {
    scene = (scene + by + picks.length) % picks.length;
    all(".slide").forEach((e, i) => {
      e.classList.toggle("active", i === scene);
      e.setAttribute("aria-hidden", i !== scene);
    });
    q(".hero-text").innerHTML = heroWords();
    q(".current").textContent = ordinal(scene + 1);
    q(".meter b").style.transform = "translateX(" + 100 * scene + "%)";
  }
  const feature =
    () => `<section class="feature"><div class="shell"><div class="feature-photo">${img("pine-people", "소나무 숲이 내다보이는 명상실")}</div>
 <div><div class="over">RESTEL SOUND ROOM</div><h2>지금, 눈을 감고<br>숲을 들어 보세요.</h2><p>예약 없이도 잠깐 쉬어 갈 수 있어요.<br>나무 사이로 부는 바람과 새소리에 귀를 기울여 보세요.</p>
 <button class="rt-btn" data-sound="forest">${icon("play")}숲 소리 듣기</button><a class="under" href="/sound">사운드룸</a></div></div></section>`;
  const hostLink = () =>
    `<section class="rt-host-card"><div class="shell"><div><div class="over">RESTEL HOST</div><h2>당신의 공간에서는<br>어떻게 쉬나요?</h2><p>조용한 작업실부터 숲을 품은 다실까지, 함께할 호스트를 찾습니다.</p><a class="rt-btn light" href="/hosts">호스트 입점 안내</a></div></div></section>`;
  const choices = [
    [
      "quiet",
      "몸과 마음 내려놓기",
      "003",
      [
        ["nap", "담요를 덮고 누운 마루"],
        ["sunset", "노을이 내리는 요가 매트"],
        ["together", "여럿이 느긋하게 머무는 테라스"],
      ],
    ],
    [
      "focus",
      "한 가지에 깊이 빠지기",
      "lp-people",
      [
        ["record", "천천히 돌아가는 레코드"],
        ["book", "책으로 둘러싸인 다락"],
        ["read", "차 한 잔과 책 한 권이 놓인 마루"],
      ],
    ],
    [
      "nature",
      "자연에 귀 기울이기",
      "pine",
      [
        ["listen", "소나무 사이로 부는 바람"],
        ["ocean", "창 너머로 밀려오는 파도"],
        ["leaf", "온실에 비치는 오후의 빛"],
      ],
    ],
    [
      "senses",
      "평소에 지나친 감각 깨우기",
      "tea",
      [
        ["aroma", "오래된 기억을 꺼내는 향기"],
        ["tea", "같은 찻잎에서 우린 두 잔"],
        ["krest", "다식과 명상이 있는 찻자리"],
      ],
    ],
  ];
  const matchCall = () =>
    `<aside class="match-call"><img src="/brand/symbol-teal.svg" alt=""><div><h3>오늘은 어떻게 쉬고 싶나요?</h3><p>마음이 가는 장면을 고르면 어울리는 프로그램을 추천해 드려요.</p></div><a class="rt-btn border" href="/match">나의 쉼 찾기</a></aside>`;
  function matchPage() {
    const mood = choices.find(([id]) => id === slug);
    const list = mood
      ? mood[3].map(([id, title]) => [
          id,
          title,
          { nap: "002", together: "terrace", read: "010", krest: "007" }[id] ||
            prog(id).room.images[0],
          interval(prog(id).minutes),
        ])
      : choices;
    return `<section class="page shell matching">
 ${caption("Find your rest  ·  " + (mood ? "2 / 2" : "1 / 2"), mood ? "어떤 장면이 더 끌리나요?" : "오늘은 어떻게 쉬고 싶나요?", mood ? { quiet: "잠깐 누울까요, 바다가 보이는 마루에 앉아 볼까요?", focus: "음반 한 장이나 책 한 권을 곁에 둔다면 어디가 좋을까요?", nature: "숲과 바다, 온실 중 오늘 머물고 싶은 곳을 골라 보세요.", senses: "오늘 가장 오래 기억하고 싶은 향이나 맛을 골라 보세요." }[mood[0]] : "마음에 드는 사진을 두 번 고르면 나에게 어울리는 프로그램을 만날 수 있어요.")}
 <div class="mood ${mood ? "landscapes" : ""}">${list.map(([id, label, pic, dur]) => `<a href="${mood ? "/programs/" + id + "?pick=" + mood[0] : "/match/" + id}"><div class="crop ${id}">${img(pic, "", true)}</div><h3>${label}</h3>${mood ? `<p>${dur}  ·  ${prog(id).room.kind}</p>` : ""}</a>`).join("")}</div>
 <a class="under" href="${mood ? "/match" : "/programs"}">${mood ? "처음부터 다시 고르기" : "모든 프로그램 보기"}</a></section>`;
  }

  function home() {
    return `${slides()}<div class="search-wrap">${searchbox()}</div>
 <section class="shell recommendations">
  <div class="heading"><h2>오늘의 추천 공간</h2>${tabs()}<a class="under" href="/explore">전체 보기</a></div>
  <div id="collection">${cards(selectedSpaces(), tile)}</div><div class="explainer">예약은 직영점과 입점 공간에서만 가능해요. ‘공간 예시’는 레스텔이 호스트와 함께 만들고 싶은 공간입니다.</div>
 </section>
 <section class="shell rt-section ruled">${heading("공간마다 다른 쉼 프로그램", "programs")}${cards([prog("tea"), prog("record"), prog("leaf")], programCard)}${matchCall()}</section>
 ${feature()}<section class="shell rt-section">${heading("레스텔 저널", "journal")}${cards(articles, articleCard)}</section><section class="origin"><div class="shell"><div class="over">REST + TEL</div><h2>쉬러 가는 곳에도<br>이름이 생겼습니다.</h2><p>호텔, 모텔, 호스텔. 그 옆에 우리가 더하고 싶은 이름, 레스텔.</p><div class="acts"><a href="/about" class="under">브랜드 소개</a><a href="/greeting" class="under">대표 인사말</a></div></div></section>${hostLink()}`;
  }
  function results() {
    const matches = places.filter(matchRoom);
    const listed = partners.filter(
      (p) =>
        (!filter[0] || fields[0][2][filter[0]] === p.region) &&
        (!filter[1] || p.themes.includes(filter[1] - 1)) &&
        (!filter[3] || filter[3] <= p.max) &&
        partnerOffers(p).length > 0,
    );
    const filtered = [
      ...matches.filter((r) => r.live),
      ...listed,
      ...matches.filter((r) => !r.live),
    ];
    const liveCount = filtered.filter((x) => x.live).length;
    const sampleCount = filtered.length - liveCount;
    return `<div class="result-line"><h2>운영 공간 ${liveCount}곳</h2>${sampleCount ? `<span>공간 예시 ${sampleCount}곳</span>` : ""}
  <label class="switch"><input type="checkbox" id="onlyLive" ${onlyLive ? "checked" : ""}>예약 가능한 곳만</label></div>
  ${filtered.length ? cards(filtered, tile) : empty("조건에 맞는 공간이 없어요.", "다른 테마나 지역을 선택해 보세요.", '<button class="rt-btn" data-reset>조건 초기화</button>')}`;
  }
  function loadQuery() {
    const raw = params.get("f") || "";
    const fieldsParam = raw.includes(",") ? raw.split(",") : raw.split("");
    filter = fields.map((v, i) =>
      /^[0-9]{1,2}$/.test(fieldsParam[i]) && v[2][+fieldsParam[i]]
        ? +fieldsParam[i]
        : 0,
    );
    onlyLive = params.get("live") === "1";
    keyword = (params.get("q") || "").slice(0, 45);
  }
  function spacesPage() {
    loadQuery();
    return `<section class="shell page">${caption("Explore spaces", "공간 찾기", "어디에서, 어떻게 쉬고 싶으세요? 직영점과 입점 공간에서 예약을 요청할 수 있어요. ‘공간 예시’는 예약을 받지 않습니다.")}
 ${searchbox()}<form id="words"><label>${icon("search")}<input type="search" maxlength="45" aria-label="공간 또는 프로그램 검색" value="${esc(keyword)}" placeholder="공간, 동네, 프로그램 이름으로 검색"></label><button class="under" type="button" data-reset>초기화</button></form>
 <div id="results">${results()}</div><a class="rt-btn border more" href="/spaces">운영 중인 공간 전체 보기</a></section>${hostLink()}`;
  }
  const shutter = (r, i) =>
    `<button class="crop ${r.id}" data-photo="${i}" aria-label="${r.name} 사진 ${i + 1} 크게 보기">${img(r.images[i], r.name, true)}${i === 2 ? `<span>${icon("grid")}사진 ${r.images.length}장</span>` : ""}</button>`;
  const commonIntro = () =>
    `<div class="explainer">신촌점 현장 사진과 AI로 만든 연출 이미지를 함께 담았습니다. 사진을 누르면 구분해서 볼 수 있어요.</div>`;
  function spaceView(r) {
    activeRoom = r;
    let live = r.live;
    const option =
      prog(
        sessionMap[plans.findIndex((p) => p.code === params.get("session"))],
      ) || venueSession(r);
    return `<article class="shell page place">
 <div class="heading"><div class="top-text">${caption(status(r), r.name, r.region + " " + r.area + "  ·  " + r.kind + "  ·  최대 " + r.max + "인")}</div>${saveBtn("space/" + r.id)}</div>
 <div class="collage ${r.images.length === 2 ? "pair" : ""}">${r.images
   .slice(0, 3)
   .map((x, i) => shutter(r, i))
   .join("")}</div>
 ${live ? commonIntro() : '<p class="explainer">호스트를 위해 구성한 입점 예시입니다. 사진은 AI로 만든 연출 이미지이며 예약은 받지 않습니다.</p>'}
 <div class="columns"><div>
 <h2>${r.intro}</h2><p class="rt-prose">${r.story}</p><h3>${live ? "준비된 물품" : "호스트 준비물 예시"}</h3><div class="inventory">${r.kit.map((k) => `<span>${icon("tick")}${k}</span>`).join("")}</div>
 <h3>${live ? "이용권별 추천 프로그램" : "여기서 즐기는 프로그램"}</h3>
 ${r.programs
   .map((key, i) => {
     const a = prog(key),
       b = plans[i];
     return `<div class="offering"><a href="/programs/${key}">${img(a.image, a.name)}<div><b>${live ? b.name + " · " : ""}${a.name}</b><span>${live ? b.time + " · " + (b.pp ? "1인 " + won(b.rates[0]) + " · 2인부터" : b.base + "인 " + won(b.rates[0]) + "부터") : a.minutes + "분 · 진행 순서 보기"}</span></div></a>${live ? `<button class="under" data-book="${i}">요금 확인</button>` : ""}</div>`;
   })
   .join("")}
 </div><aside class="sidebox"><div class="over">${live ? "RESTEL SINCHON" : "RESTEL CONCEPT"}</div><h3>${live ? "한 팀만 쓰는 휴식 공간" : "공간이 마음에 드셨나요?"}</h3>
 <p>${live ? "평일 2인 1시간 " + won(plans[0].rates[0]) + "부터<br>07:00 – 24:00 · 만 19세 이상" : "이 공간에서 영감을 받은 활동은 어디에서나 따라 할 수 있어요."}</p>
 ${live ? `<button class="rt-btn" data-book="${sessionMap.indexOf(option.id)}">${icon("calendar")}예약 요청하기</button><a href="/contact">신촌점에 문의하기</a>` : `<a class="rt-btn" href="/programs/${r.programs[0]}">프로그램 살펴보기</a><a href="/hosts">비슷한 공간을 운영한다면</a>`}
 ${r.sound ? `<button class="hear" data-sound="${r.sound}">${icon("sound")} ${r.sound === "forest" ? "숲" : "파도"} 소리 듣기</button>` : ""}
 </aside></div></article>`;
  }
  function programsPage() {
    return `<section class="shell page">${caption("Rest programs", "쉼 프로그램", "하루 중 비워 둔 시간을 어떻게 보내고 싶으세요? 준비물과 순서를 보고 집에서도 따라 해 보세요.")}<a href="/match" class="under match-link">나의 쉼 찾기</a>${tabs()}
<div id="collection">${cards(selectedPrograms(), programCard)}</div></section>${feature()}`;
  }
  function program(p) {
    const r = p.room,
      mood = choices.find(
        (x) =>
          x[0] === new URLSearchParams(search).get("pick") &&
          x[3].some(([id]) => id === p.id),
      );
    return `<div class="shell page">
 <div class="detail-top"><div class="crop ${p.id}">${img(p.image, p.name, true)}</div>
 <div>${caption((mood ? "오늘의 추천  ·  " : "") + themes[p.theme] + "  ·  " + p.minutes + "분", p.name, p.sub)}
 <div class="acts"><button class="rt-btn" data-guide="${p.id}">${icon("play")}가이드 시작</button>${saveBtn("program/" + p.id)}</div>${mood ? '<a class="under match-back" href="/match/' + mood[0] + '">다른 장면 고르기</a>' : ""}</div></div>
 <div class="columns"><div><h2>이렇게 쉬어 보세요</h2>
 <div class="rt-steps">${p.steps.map(([mins, title, body]) => `<div><strong>${mins}분</strong><div><h3>${title}</h3><p>${body}</p></div></div>`).join("")}</div>
 <p class="explainer">시간 배분은 레스텔이 추천하는 예시입니다. 장소와 기분에 따라 이전·다음 단계를 자유롭게 오갈 수 있어요.</p>
 ${r.sound ? `<button class="audio-line" data-sound="${r.sound}">${icon("sound")} ${r.sound === "forest" ? "숲" : "파도"} 소리 미리 듣기</button>` : ""}
 </div><aside class="sidebox">${img(r.images[0], r.name)}<small>${status(r)}</small><h3>${r.name}</h3><p>${r.kit.join(" · ")}</p>${r.live ? `<button class="rt-btn" data-book="${sessionMap.indexOf(p.id)}">${plans[sessionMap.indexOf(p.id)].name} 예약 요청</button><a href="/spaces/sinchon">신촌점 둘러보기</a>` : `<a href="/inspiration/${r.id}" class="rt-btn">공간 콘셉트 보기</a><a href="/spaces/sinchon">예약 가능한 신촌점 보기</a>`}</aside></div></div>`;
  }
  function read(a) {
    const [id, t, k, photo, s, paragraphs, p, link] = a;
    return `<article class="shell page essay">${caption(k, t, s)}<div class="crop">${img(photo, t, true)}</div>
 <div class="words">${paragraphs.map((x) => "<p>" + x + "</p>").join("")}<div class="acts"><a class="rt-btn" href="/programs/${p}">${prog(p).name} 체험하기</a>${saveBtn("read/" + id)}</div><a href="/journal/${link}" class="under">관련 글 이어 읽기</a></div></article>`;
  }
  function soundPage() {
    return `<section class="shell page">${caption("Sound room", "사운드룸", "잠시 화면에서 눈을 떼고, 듣고 싶은 풍경과 시간을 골라 보세요.")}
 <div class="audio-grid">${["forest", "sea"].map((id, i) => `<button data-sound="${id}">${img(i ? "sea-main" : "pine", i ? "바닷가" : "솔숲", true)}<div><span class="over">${i ? "Seaside" : "Forest"}</span><h2>${i ? "잔잔한 파도" : "바람이 지나는 숲"}</h2></div><span class="circle">${icon("play")}</span></button>`).join("")}</div>
 <div class="explainer">온라인에서 편하게 쉴 수 있도록 만든 자연음입니다. 공간에서 직접 녹음한 소리는 아닙니다.</div>
 <div class="rt-section ruled">${heading("소리와 함께하는 프로그램", "programs")}${cards([prog("listen"), prog("ocean"), prog("read")], programCard)}</div></section>`;
  }
  function shelf() {
    const catalog = [...places, ...partners];
    const isSaved = (p) =>
      saved.includes(
        p.partner ? "partner/" + encodeURIComponent(p.slug) : "space/" + p.id,
      );
    let shelves = [
      ["space", "공간", catalog, tile],
      ["program", "프로그램", programs, programCard],
      ["read", "저널", articles, articleCard],
    ];
    return `<section class="shell page shelf">${caption("My collection", "저장한 목록", "하트를 누른 공간과 프로그램, 글이 이 브라우저에 보관됩니다.")}${
      catalog.some(isSaved) ||
      programs.some((p) => saved.includes("program/" + p.id)) ||
      articles.some((a) => saved.includes("read/" + a[0]))
        ? shelves
            .map(([kind, title, list, fn]) => {
              let entries = list.filter((p) =>
                kind === "space"
                  ? isSaved(p)
                  : saved.includes(kind + "/" + (p.id || p[0])),
              );
              return entries.length
                ? "<h2>" + title + "</h2>" + cards(entries, fn)
                : "";
            })
            .join("")
        : empty(
            "아직 저장한 항목이 없어요.",
            "눈길이 가는 사진에서 하트를 눌러 보세요.",
            '<a class="rt-btn" href="/explore">공간 찾기</a>',
          )
    }</section>`;
  }
  function estimate(plan, rate, guests) {
    return plan.pp
      ? plan.rates[rate] * guests
      : plan.rates[rate] + Math.max(guests - plan.base, 0) * plan.extra;
  }

  function render() {
    const screens = {
      home,
      spaces: spacesPage,
      space: () => spaceView(room(slug)),
      programs: programsPage,
      program: () => program(prog(slug)),
      sound: soundPage,
      match: matchPage,
      read: () => read(articles.find((a) => a[0] === slug)),
      saved: shelf,
    };
    return screens[route]();
  }
  function syncQuery() {
    const f = filter.join(",");
    const query = new URLSearchParams({ f, live: onlyLive ? "1" : "0" });
    if (keyword.trim()) query.set("q", keyword.trim());
    if (route !== "spaces") {
      location.assign("/explore?" + query);
      return;
    }
    history.replaceState(history.state, "", "/explore?" + query);
  }
  function runSearch() {
    syncQuery();
    if (route !== "spaces") return;
    q(".finder").outerHTML = searchbox();
    q("#words input").value = keyword;
    q("#results").innerHTML = results();
    syncSaved();
  }
  function bind(scope) {
    root = scope;
    main = q(".rt-content");
    panel = q("#panel");
    gallery = q("#gallery");
    booking = q("#reserve");
    player = q("#player");
    if (route === "space") activeRoom = room(slug);
    if (route === "spaces") loadQuery();
    try {
      const arr = JSON.parse(localStorage.getItem("restel.collection.2"));
      if (Array.isArray(arr))
        saved = arr.filter(
          (k) =>
            typeof k === "string" &&
            (/^(space|program|read)\/[a-z]+$/.test(k) ||
              k.startsWith("partner/")),
        );
    } catch {}

    if (route === "saved") main.innerHTML = shelf();
    window.addEventListener("storage", (event) => {
      if (event.key && event.key !== "restel.collection.2") return;
      try {
        const collection = JSON.parse(event.newValue || "[]");
        saved = Array.isArray(collection) ? collection : [];
        if (route === "saved") main.innerHTML = shelf();
        syncSaved();
      } catch {}
    });
    if (route === "program" && params.has("pick"))
      main.innerHTML = program(prog(slug));
    if (q(".rt-hero")) gestures(q(".rt-hero"), changeScene);
    if (q("#words")) {
      const input = q("#words input");
      q("#words").onsubmit = (e) => {
        e.preventDefault();
        keyword = input.value;
        runSearch();
      };
      input.oninput = () => {
        keyword = input.value;
        syncQuery();
        q("#results").innerHTML = results();
        syncSaved();
      };
    }
    syncSaved();
    window.addEventListener("pageshow", (e) => {
      if (e.persisted) {
        try {
          saved = JSON.parse(
            localStorage.getItem("restel.collection.2") || "[]",
          );
          if (!Array.isArray(saved)) saved = [];
        } catch {
          saved = [];
        }
        if (route === "saved") main.innerHTML = shelf();
        syncSaved();
      }
    });
    function openPanel(type) {
      let title, body;
      if (typeof type === "number") {
        const [, lb, ops] = fields[type];
        title = lb + " 선택";
        body = `<div class="options">${ops.map((s, i) => `<button data-choice="${type}:${i}" aria-pressed="${filter[type] === i}">${i === 0 ? ["지역 전체", "모든 테마", "모든 시간", "인원 제한 없음"][type] : s}${i === filter[type] ? icon("tick") : ""}</button>`).join("")}</div>`;
        if (type === 0)
          body +=
            '<p class="explainer">공간 예시의 지역은 입점을 가정한 설정입니다. 운영 중인 공간만 보려면 ‘예약 가능한 곳만’을 선택해 주세요.</p>';
      }
      q(".panel-inside").innerHTML =
        `<div class="line"><h2 id="panel-name">${title}</h2>${closeButton}</div>${body}`;
      panel.showModal();
    }
    let idx = 0;
    function showPhoto(i) {
      const p = activeRoom;
      idx = (i + p.images.length) % p.images.length;
      q("#photo-title").textContent = p.name;
      q("#large-photo").src = asset(p.images[idx]);
      q("#large-photo").alt = p.name + " " + (idx + 1);
      q("#photo-name").textContent =
        p.live && idx < 4
          ? "현장 사진 · " +
            ["실내 전경", "달문과 마루", "테라스", "차림 코너"][idx]
          : "연출 이미지 · " + p.name;
      q("#photo-total").textContent =
        ordinal(idx + 1) + " / " + ordinal(p.images.length);
      const strip = q("#thumbnails");
      all("button", strip).forEach((b, k) =>
        b.setAttribute("aria-current", k === idx),
      );
      strip.scrollLeft =
        strip.children[idx].offsetLeft - strip.clientWidth / 2 + 34;
    }
    function album(i) {
      q("#thumbnails").innerHTML = activeRoom.images
        .map(
          (pic, j) =>
            `<button data-index="${j}">${img(pic, "사진 " + (j + 1), true)}</button>`,
        )
        .join("");
      gallery.showModal();
      showPhoto(i);
    }
    gestures(q(".photo-box"), (by) => showPhoto(idx + by));
    gallery.onkeydown = (e) => {
      if (["ArrowRight", "ArrowLeft"].includes(e.key))
        showPhoto(idx + (e.key === "ArrowRight" ? 1 : -1));
    };
    let guests = 2,
      rate = 0,
      chosen = 0;
    const picker = q("#package");
    plans.forEach((p) =>
      picker.add(new Option(p.name + " · " + p.time, p.code)),
    );
    function book(i) {
      chosen = i;
      const party = Number(params.get("people"));
      guests =
        Number.isInteger(party) && party > 0 && party <= 6
          ? party
          : filter[3] || 2;
      booking.showModal();
      refresh();
      booking.scrollTop = 0;
    }

    function price(plan) {
      return estimate(plan, rate, guests);
    }
    all(".rt-filters").forEach((el) => {
      el.innerHTML =
        '<div class="week" role="group" aria-label="이용일 구분"><button data-rate="0">평일</button><button data-rate="1">주말·공휴일</button></div>' +
        '<div role="group" aria-label="이용 인원" class="counter"><button aria-label="인원 줄이기" data-guests="-1">' +
        icon("minus") +
        '</button><output aria-live="polite"></output><button aria-label="인원 늘리기" data-guests="1">' +
        icon("plus") +
        "</button></div>";
    });
    function refresh() {
      const p = plans[chosen],
        min = booking.open && p.pp ? 2 : 1;
      guests = Math.max(min, Math.min(p.max, Math.trunc(guests)));
      all("[data-rate]").forEach((b) =>
        b.setAttribute("aria-pressed", String(rate === Number(b.dataset.rate))),
      );
      all("[data-guests]").forEach(
        (b) =>
          (b.disabled =
            +b.dataset.guests > 0 ? guests >= p.max : guests <= min),
      );
      all(".counter output").forEach((n) => (n.textContent = guests + "인"));
      if (!booking.open) return;
      picker.value = p.code;
      q("#start-range").textContent = "시작 가능 시간 " + p.start;
      q("#package-info").textContent = p.description;
      const img = q(".booking-image");
      img.src = asset(p.pic);
      img.style.objectPosition = [
        "68% center",
        "18% center",
        "74% center",
        "center 60%",
      ][chosen];
      img.hidden = false;
      q("#total").textContent = won(price(p));
      q("#breakdown").textContent =
        (rate === 0 ? "평일" : "주말·공휴일") +
        " · " +
        (p.pp
          ? "1인 " + won(p.rates[rate]) + " × " + guests + "인 (최소 2인)"
          : "기본 " +
            p.base +
            "인 " +
            won(p.rates[rate]) +
            (guests > p.base
              ? " + 추가 " +
                (guests - p.base) +
                "인 " +
                won(p.extra * (guests - p.base))
              : ""));
      q("#request").href =
        "/book/sinchon?session=" + p.code + "&people=" + guests;
    }
    picker.onchange = () => {
      chosen = picker.selectedIndex;
      refresh();
    };
    let audio = null,
      timer = null,
      step = 0,
      activity = null,
      remaining = 0,
      due = 0,
      duration = 5,
      ambient = "";
    function silence() {
      if (audio) {
        audio.pause();
        audio = null;
      }
    }
    function clock() {
      const t = Math.max(0, Math.ceil(remaining / 1000));
      if (q("#clock"))
        q("#clock").textContent =
          (t >= 3600 ? ordinal(Math.floor(t / 3600)) + ":" : "") +
          ordinal(Math.floor(t / 60) % 60) +
          ":" +
          ordinal(t % 60);
      if (q(".rt-progress i"))
        q(".rt-progress i").style.width =
          100 - (100 * remaining) / totalTime() + "%";
    }
    function totalTime() {
      return (activity ? activity.steps[step][0] : duration) * 60000;
    }
    function pause() {
      clearInterval(timer);
      if (timer) remaining = Math.max(0, due - Date.now());
      timer = null;
      if (audio) audio.pause();
      if (q("[data-toggle]"))
        q("[data-toggle]").innerHTML =
          icon("play") +
          (remaining <= 0
            ? "다시 시작"
            : remaining === totalTime()
              ? "시작"
              : "이어 하기");
    }
    function playSound() {
      if (!ambient) return;
      if (!audio) {
        audio = new Audio("/restel/sound/" + ambient + ".mp3");
        audio.loop = true;
        audio.volume = 0.65;
      }
      const now = audio;
      now.play().catch(() => {
        if (audio === now && q("#play-hint")) {
          pause();
          q("#play-hint").textContent =
            "소리를 재생할 수 없어요. 재생을 다시 눌러 주세요.";
        }
      });
    }
    function togglePlaying() {
      if (timer) {
        pause();
        clock();
        return;
      }
      if (remaining <= 0) {
        remaining = totalTime();
        if (!activity)
          q("#play-hint").textContent =
            "가볍게 눈을 감고, 소리가 멀어졌다 가까워지는 순간을 들어 보세요.";
      }
      due = Date.now() + remaining;
      playSound();
      q("[data-toggle]").innerHTML = icon("pause") + "일시 정지";
      timer = setInterval(() => {
        remaining = Math.max(0, due - Date.now());
        clock();
        if (remaining === 0) {
          pause();
          if (activity) {
            changeStep(1);
            if (step < activity.steps.length) togglePlaying();
          } else {
            silence();
            q("#play-hint").textContent = "오늘의 듣기를 마쳤습니다.";
          }
        }
      }, 250);
    }
    function changeStep(delta) {
      pause();
      silence();
      step = Math.max(0, step + delta);
      if (activity && step === activity.steps.length) {
        player.innerHTML = `<div class="player-body">${closeButton}<div class="over">Restel</div><h2 id="player-title">오늘의 쉼을 마쳤습니다.</h2><button class="rt-btn close-done">닫기</button></div>`;
        return;
      }
      renderPlayer();
    }
    function renderPlayer() {
      const item = activity?.steps[step],
        isForest = ambient === "forest";
      const pic = activity ? activity.image : isForest ? "pine" : "sea-main";
      remaining = totalTime();
      player.innerHTML = `<div class="player-body"><div class="player-photo">${img(pic, "", true)}${closeButton}</div>
 <div class="over">${item ? activity.name + " · " + (step + 1) + " / 3" : "RESTEL SOUND ROOM"}</div>
 <h2 id="player-title">${item ? item[1] : isForest ? "바람이 지나는 숲" : "잔잔한 파도"}</h2>
 <p id="play-hint">${item ? item[2] : "가볍게 눈을 감고, 소리가 멀어졌다 가까워지는 순간을 들어 보세요."}</p>
 ${!item ? `<div class="durations">${[1, 5, 10, 20].map((t) => `<button data-duration="${t}" aria-pressed="${duration === t}">${t}분</button>`).join("")}</div>` : ""}
 <div id="clock" role="timer"></div><div class="rt-progress"><i></i></div><div class="acts">
 ${item ? `<button data-skip="-1" ${step ? "" : "disabled"}>이전</button>` : ""}<button class="rt-btn" data-toggle>${icon("play")}시작</button>
 ${item ? `<button data-skip="1">${step === 2 ? "완료" : "다음"}</button>` : ""}</div>
 ${
   item
     ? `<div class="durations sounds">${[
         ["", "무음"],
         ["forest", "숲 소리"],
         ["sea", "파도 소리"],
       ]
         .map(
           ([k, n]) =>
             `<button data-bed="${k}" aria-pressed="${k === ambient}">${n}</button>`,
         )
         .join("")}</div>`
     : ""
 }
 </div>`;
      clock();
    }
    function openPlayer(key, track) {
      pause();
      silence();
      step = 0;
      duration = 5;
      activity = prog(key);
      ambient = track || "";
      renderPlayer();
      player.showModal();
      if (track) togglePlaying();
    }
    player.onclose = () => {
      pause();
      silence();
      activity = null;
    };
    root.addEventListener("change", (e) => {
      const el = e.target;
      if (el.id === "onlyLive") {
        onlyLive = el.checked;
        runSearch();
      }
    });
    root.addEventListener("click", (e) => {
      const btn = e.target.closest("button,a,dialog");
      if (!btn) return;
      if (btn.tagName === "DIALOG") {
        if (btn === e.target) btn.close();
        return;
      }
      if (btn.tagName === "A") {
        if (btn.closest("#panel")) panel.close();

        return;
      }
      const a = btn.dataset;
      if (btn.matches(".close,.close-done")) btn.closest("dialog").close();
      else if ("turn" in a) turnPhoto(btn);
      else if ("field" in a) openPanel(+a.field);
      else if ("choice" in a) {
        const [i, v] = a.choice.split(":").map(Number);
        filter[i] = v;
        panel.close();
        if (route === "spaces") runSearch();
        else q(".finder").outerHTML = searchbox();
        q('[data-field="' + i + '"]').focus({ preventScroll: true });
      } else if ("search" in a) runSearch();
      else if ("reset" in a) {
        filter = [0, 0, 0, 0];
        keyword = "";
        onlyLive = false;
        runSearch();
      } else if ("save" in a) toggleSaved(a.save);
      else if ("scene" in a) changeScene(+a.scene);
      else if ("tab" in a) {
        tabFilter = +a.tab;
        if (route === "home")
          q(".recommendations .under").href = tabFilter
            ? "/explore?f=0" + tabFilter + "00"
            : "/explore";
        all("[data-tab]").forEach((b) =>
          b.setAttribute("aria-pressed", String(b === btn)),
        );
        q("#collection").innerHTML =
          route === "home"
            ? cards(selectedSpaces(), tile)
            : cards(selectedPrograms(), programCard);
        syncSaved();
      } else if ("photo" in a) album(+a.photo);
      else if ("index" in a) showPhoto(+a.index);
      else if ("step" in a) showPhoto(idx + Number(a.step));
      else if ("book" in a) book(+a.book);
      else if ("rate" in a) {
        rate = +a.rate;
        refresh();
      } else if ("guests" in a) {
        guests = Math.min(6, Math.max(1, guests + Number(a.guests)));
        refresh();
      } else if ("guide" in a) openPlayer(a.guide, "");
      else if ("sound" in a) openPlayer(null, a.sound);
      else if ("toggle" in a) togglePlaying();
      else if ("duration" in a) {
        const running = !!timer;
        pause();
        duration = +a.duration;
        renderPlayer();
        if (running) togglePlaying();
      } else if ("skip" in a) changeStep(+a.skip);
      else if ("bed" in a) {
        silence();
        ambient = a.bed;
        all("[data-bed]").forEach((b) =>
          b.setAttribute("aria-pressed", String(b === btn)),
        );
        if (timer) playSound();
      }
    });

    window.addEventListener("pagehide", () => {
      pause();
      silence();
    });
  }
  return { render, bind };
}
