/* Мостик для админки: в режиме редактирования (?edit=1 внутри админки)
   подставляет неопубликованные данные (товары, новости, отрасли, контакты). На обычном сайте ничего не делает. */
(function () {
  if (!/[?&]edit=1/.test(location.search)) return;
  document.documentElement.classList.add('dc-edit');
  try {
    var p = window.parent;
    if (p && p !== window && p.__dcFrameData) {
      var d = p.__dcFrameData();
      for (var k in d) if (Object.prototype.hasOwnProperty.call(d, k)) window[k] = d[k];
    }
  } catch (e) { /* админка на другом адресе — показываем опубликованное */ }
})();
