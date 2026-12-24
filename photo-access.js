(() => {
  "use strict";
  const button = document.getElementById("photoPermission");
  const result = document.getElementById("photoResult");
  const bridge = window.vkBridge;
  const show = text => { result.textContent = text; };
  const appId = new URLSearchParams(location.search).get("vk_app_id");
  if (!bridge || typeof bridge.send !== "function" || (appId && appId !== "54897590") || (!appId && window.parent === window)) {
    show("Откройте Test wall check внутри ВК.");
    return;
  }
  const code = error => {
    const data = error?.error_data;
    const value = data?.error_reason?.error_code ?? data?.error_code ?? error?.error_code;
    return /^\d{1,8}$/.test(String(value)) ? " Код " + value + "." : "";
  };
  button.disabled = false;
  show("Нажмите кнопку и проверьте запрос в окне ВК.");
  button.onclick = async () => {
    if (button.disabled) return;
    button.disabled = true;
    show("Ожидаем ответ ВК…");
    try {
      const auth = await bridge.send("VKWebAppGetAuthToken", { app_id: 54897590, scope: "photos" });
      if (!auth?.access_token) { show("ВК не выдал ключ. Доступ не подтверждён."); return; }
      const scopes = Array.isArray(auth.scope) ? auth.scope :
        typeof auth.scope === "string" ? auth.scope.trim().split(/[,\s]+/) : [];
      const declared = scopes.some(Boolean) && !/^\d+$/.test(String(auth.scope)) ? scopes.includes("photos") : null;
      const label = declared === null ? "VK Bridge не сообщил список прав." :
        declared ? "VK Bridge сообщил о выдаче photos." : "В списке прав VK Bridge нет photos.";
      let mask;
      try {
        const reply = await bridge.send("VKWebAppCallAPIMethod", {
          method: "account.getAppPermissions",
          params: { v: "5.199", access_token: auth.access_token }
        });
        if (!/^\d+$/.test(String(reply?.response)) || !Number.isSafeInteger(Number(reply.response))) throw new Error();
        mask = Number(reply.response);
      } catch (error) {
        show(label + " Маску прав проверить не удалось." + code(error));
        return;
      }
      const granted = (mask & 4) !== 0;
      const suffix = " Маска прав " + mask + ".";
      if (declared !== null && declared !== granted) {
        show(label + suffix + " Ответы расходятся. Право не подтверждено.");
      } else {
        show((granted ? "Право photos выдано. Удаление не проверялось." : "Право photos не выдано.") + suffix);
      }
    } catch (error) {
      show("ВК отклонил запрос или вход отменён." + code(error));
    } finally { button.disabled = false; }
  };
})();
