(() => {
  "use strict";

  const gate = document.getElementById("gate");
  const records = document.getElementById("records");
  const form = document.getElementById("unlock-form");
  const pin = document.getElementById("pin");
  const reveal = document.getElementById("reveal");
  const submit = document.getElementById("submit");
  const lock = document.getElementById("lock");
  const notice = document.getElementById("notice");
  let pending = null;
  const inviteMessage = "비공개 초대 링크로 이 수첩을 열어 주세요.";

  function initialNotice() {
    notice.textContent = window.hasNotebookInvite?.() === false ? inviteMessage : "";
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (typeof text === "string") node.textContent = text;
    return node;
  }

  function sourceLink(item) {
    if (typeof item.url !== "string") return null;
    let url;
    try {
      url = new URL(item.url);
    } catch {
      return null;
    }
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return null;
    const link = element("a", "source", item.linkLabel || "자료 열기");
    link.href = url.href;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    return link;
  }

  function render(data) {
    if (typeof data?.title !== "string" || !Array.isArray(data.sections)) {
      throw new Error("Unexpected response");
    }
    const heading = element("header", "record-heading");
    const title = element("h1", "", data.title);
    title.id = "record-title";
    title.tabIndex = -1;
    heading.append(title);
    if (data.subtitle) heading.append(element("p", "subtitle", data.subtitle));

    const layout = element("div", "record-layout");
    const nav = element("nav", "contents");
    nav.setAttribute("aria-label", "수첩 목차");
    nav.append(element("h2", "contents-title", "목차"));
    const list = element("ul", "contents-links");
    nav.append(list);
    const chapters = element("div", "chapters");

    data.sections.forEach((section, index) => {
      const chapter = element("section", "chapter");
      const sectionTitle = element("h2", "", section.title);
      sectionTitle.id = `section-${index + 1}`;
      sectionTitle.tabIndex = -1;
      chapter.setAttribute("aria-labelledby", sectionTitle.id);
      chapter.append(sectionTitle);
      const entry = element("li");
      const link = element("a", "", section.title);
      link.href = `#${sectionTitle.id}`;
      entry.append(link);
      list.append(entry);
      if (section.intro) chapter.append(element("p", "intro", section.intro));
      for (const item of section.items) {
        const row = element("article", "record-item");
        if (item.title) row.append(element("h3", "", item.title));
        if (item.text) row.append(element("p", "", item.text));
        const source = sourceLink(item);
        if (source) row.append(source);
        chapter.append(row);
      }
      chapters.append(chapter);
    });
    layout.append(nav, chapters);
    records.replaceChildren(heading, layout);
    records.hidden = false;
    gate.hidden = true;
    lock.hidden = false;
    title.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }

  function hidePassword() {
    pin.type = "password";
    reveal.setAttribute("aria-pressed", "false");
    reveal.textContent = "표시";
  }

  function clearScreen() {
    pending?.abort();
    pending = null;
    records.hidden = true;
    records.replaceChildren();
    lock.hidden = true;
    gate.hidden = false;
    form.reset();
    pin.value = "";
    pin.removeAttribute("aria-invalid");
    hidePassword();
    submit.disabled = false;
    submit.textContent = "잠금 해제";
    initialNotice();
    if (/^#section-\d+$/.test(location.hash)) {
      history.replaceState(null, "", location.pathname + location.search);
    }
  }

  reveal.addEventListener("click", () => {
    if (pin.type === "text") {
      hidePassword();
    } else {
      pin.type = "text";
      reveal.setAttribute("aria-pressed", "true");
      reveal.textContent = "숨기기";
    }
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (pending || !form.reportValidity()) return;
    const request = new AbortController();
    pending = request;
    const enteredPin = pin.value;
    pin.value = "";
    hidePassword();
    submit.disabled = true;
    submit.textContent = "확인 중…";
    notice.textContent = "";
    pin.removeAttribute("aria-invalid");
    try {
      const data = await window.openNotebook(enteredPin, request.signal);
      if (!request.signal.aborted) render(data);
    } catch (error) {
      if (request.signal.aborted) return;
      if (error?.status === 401) {
        notice.textContent = "비밀번호를 다시 확인해 주세요.";
        pin.setAttribute("aria-invalid", "true");
        pin.focus();
      } else if (error?.status === 428) {
        notice.textContent = inviteMessage;
      } else if (error?.status === 429) {
        notice.textContent = "시도 횟수를 초과했습니다. 잠시 후 다시 시도해 주세요.";
      } else {
        notice.textContent = "수첩을 열 수 없습니다. 연결을 확인한 뒤 다시 시도해 주세요.";
      }
    } finally {
      if (pending === request) {
        pending = null;
        submit.disabled = false;
        submit.textContent = "잠금 해제";
      }
    }
  });

  lock.addEventListener("click", () => {
    clearScreen();
    window.scrollTo(0, 0);
    pin.focus({ preventScroll: true });
  });
  window.addEventListener("pagehide", clearScreen);
  window.addEventListener("notebookinvitechange", clearScreen);
  window.addEventListener("pageshow", (event) => {
    if (event.persisted) clearScreen();
  });
  initialNotice();
})();
