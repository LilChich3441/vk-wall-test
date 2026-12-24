(() => {
  "use strict";
  const app = 54897590, group = 243347949, post = 30, photo = 457239019;
  const marker = "Тест VK API: один пост с тестовым JPEG.";
  const key = "test-wall-check:one-photo:v1:" + photo;
  const bridge = window.vkBridge;
  const el = name => document.getElementById("lab" + name);
  const read = el("Read"), verify = el("Verify"), panel = el("Confirm");
  const number = el("Number"), remove = el("Delete"), report = el("Report");
  const show = text => { report.textContent = text; };
  const id = new URLSearchParams(location.search).get("vk_app_id");
  if (!bridge?.send || (id && id !== String(app)) || (!id && window.parent === window)) {
    show("Откройте приложение внутри ВК."); return;
  }
  class Stop extends Error {}
  function check(ok, text) { if (!ok) throw new Stop(text); }
  let token, before, busy = false, armed = false, sent = false;
  function reset() {
    armed = false; panel.hidden = true; number.value = ""; remove.disabled = true;
  }
  function errorCode(e) {
    const data = e?.error_data?.error_reason || e?.error_data || e?.error || e;
    const nums = [data?.error_code, data?.error_subcode ?? data?.subcode].filter(x => /^\d{1,8}$/.test(String(x)));
    return nums.length ? " Код " + nums.join("/") + "." : "";
  }
  const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
  async function api(method, params = {}) {
    try {
      const r = await bridge.send("VKWebAppCallAPIMethod", {method, params: {...params, v:"5.199", access_token:token}});
      if (r?.error || r?.response == null) throw r;
      return r.response;
    } catch (e) { throw new Stop("Нет подтверждения от ВК для " + method + "." + errorCode(e)); }
  }
  async function inspect() {
    const data = await api("groups.getById", {group_ids:String(group)});
    const g = (data.groups || data)[0];
    check(g?.id === group && [1,2].includes(g.is_closed) && !g.deactivated, "ВК не подтвердил закрытую тестовую группу.");
    await pause(450);
    const rows = await api("wall.getById", {posts:"-" + group + "_" + post});
    const items = rows.items || rows, p = items[0];
    check(items.length === 1 && p?.id === post && p.owner_id === -group && p.from_id === -group &&
      p.text === marker && !p.copy_history && !p.is_deleted && Number.isSafeInteger(p.date) && p.date > 0,
      "ВК не подтвердил исходную тестовую запись от имени группы.");
    const files = p.attachments === undefined ? [] : p.attachments;
    check(Array.isArray(files) && (files.length === 0 || (files.length === 1 && files[0]?.type === "photo" &&
      files[0].photo?.owner_id === -group && files[0].photo.id === photo)), "Состав вложений отличается от тестового.");
    const likes = p.likes?.count, comments = p.comments?.count;
    check([likes,comments].every(v => Number.isSafeInteger(v) && v >= 0), "ВК не вернул счётчики лайков и комментариев.");
    return {date:p.date, likes, comments, attached:files.length === 1};
  }
  function summary(s) {
    return marker + "\n" + new Date(s.date*1000).toLocaleString("ru-RU",{timeZone:"Europe/Moscow"}) +
      " МСК · Лайков: " + s.likes + " · Комментариев: " + s.comments +
      "\n" + (s.attached ? "Фото № " + photo + " прикреплено." : "ВК не вернул вложение в посте.");
  }
  function same(a,b) { return a.date === b.date && a.likes === b.likes && a.comments === b.comments; }
  async function compare() {
    const after = await inspect();
    show(summary(after) + "\n" + (after.attached ? "Фото осталось. Повторно запрос не отправляйте." :
      !before ? "Проверьте вид записи на стене." : same(before,after) ?
      "Текст, дата и счётчики совпадают. Проверьте сам комментарий на стене." :
      "Дата или счётчики изменились. Проверьте запись вручную."));
  }
  async function run(fn) {
    if (busy) return;
    busy = true; read.disabled = verify.disabled = true; reset();
    try { await fn(); }
    catch (e) { show((e instanceof Stop ? e.message : "Проверка прервана." + errorCode(e)) +
      (sent ? " Не повторяйте удаление. Перепроверьте запись." : " Запрос удаления не отправлялся.")); }
    finally { busy = false; read.disabled = verify.disabled = false; }
  }
  read.disabled = false;
  read.onclick = () => run(async () => {
    show("Запрашиваем разрешение на фото…");
    token = null; verify.hidden = true;
    const auth = await bridge.send("VKWebAppGetAuthToken", {app_id:app,scope:"photos"});
    check(auth?.access_token,"Нет подтверждения входа.");
    token = auth.access_token;
    const mask = Number(await api("account.getAppPermissions"));
    check(Number.isSafeInteger(mask) && mask >= 0 && (mask & 4), "Право photos не подтверждено.");
    await pause(450);
    show("Проверяем группу и пост…");
    const s = await inspect();
    if (!s.attached) { show(summary(s)); return; }
    check(s.likes > 0 && s.comments > 0, "Нужны лайк и контрольный комментарий под записью.");
    let previous;
    try { previous = localStorage.getItem(key); }
    catch { throw new Stop("Не удаётся проверить журнал попыток. Удаление отключено."); }
    if (sent || previous !== null) {
      sent = true; verify.hidden = false; show(summary(s) + "\nПопытка уже была в мини-приложении. Доступна только проверка."); return;
    }
    before = s;
    show(summary(s)); panel.hidden = false; armed = true;
  });
  number.oninput = () => { remove.disabled = busy || !armed || number.value !== String(photo); };
  el("Cancel").onclick = () => { reset(); token = null; show("Отменено. Ничего не отправлено на удаление."); };
  verify.onclick = () => run(compare);
  remove.onclick = event => {
    if (!event.isTrusted || busy || sent || !armed || number.value !== String(photo)) return;
    run(async () => {
      show("Повторная сверка перед удалением…");
      const current = await inspect();
      check(current.attached && same(before,current),"Запись изменилась. Удаление отменено.");
      check(localStorage.getItem(key) === null,"Попытка уже зарегистрирована.");
      localStorage.setItem(key,JSON.stringify(before));
      sent = true; verify.hidden = false;
      const result = await api("photos.delete", {owner_id:-group,photo_id:photo});
      check(result === 1,"ВК не подтвердил удаление.");
      show("ВК вернул 1. Проверяем пост…");
      await pause(1600); await compare();
    });
  };
})();
