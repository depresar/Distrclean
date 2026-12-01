/* Дистрклин — блок «Новости» на главной.
   Чтобы добавить новость: допишите объект в начало массива NEWS.
   video — путь к видео (необязательно), poster — картинка-обложка,
   text — абзацы через пустую строку. На главной показываются 3 последние. */
window.NEWS = [
  {
    id: 'hospital-linen',
    tag: 'Кейс',
    title: 'Надежда умирает последней — даже когда изделие в сгустках крови',
    poster: 'assets/news/hospital-linen.jpg',
    // фото «до / после» — показываются в тексте после абзаца с номером compareAfter (счёт с 0)
    compare: ['assets/news/hospital-linen-before.jpg', 'assets/news/hospital-linen-after.jpg'],
    compareAfter: 1,
    text: [
      'В больницах после сложных операций текстиль часто отправляют в утиль (ну так должно быть, но не в наших случаях 🫣): кровь, биологические жидкости, лекарственные препараты — кажется, что ткань уже не спасти. Но, как и в медицине, надежда умирает последней.',
      'На фото — результат работы нашего специалиста: слева простыня, которую уже готовы были списать, справа — она же после обработки. Чистая, следов биологии и повреждений волокон ткани нет.',
      'Почему это важно для клиник, больниц и прачечных, работающих с ЛПУ?',
      'Кровь — это белковое загрязнение, которое нельзя удалить обычным порошком или высокой температурой. Здесь нужны специальные ферментные составы, щелочные агенты и дезинфекторы. Такие решения мы внедряем каждый день: автоматические системы подачи химии и профессиональные концентраты, которые расщепляют сложные загрязнения, не разрушая ткань.',
      'И речь не только про экономию на закупке нового белья, но и о возможности продлить жизнь текстилю, который уже прошёл через героические операции врачей, — он заслуживает второго шанса.',
      'Есть сложные загрязнения, с которыми не справляетесь?',
      '📩 Пишите нам — разберём ваш случай и покажем, что можно спасти даже то, что, казалось бы, уже не подлежит эксплуатации.'
    ]
  },
  {
    id: 'pir-expo-2026',
    tag: 'Выставка',
    title: 'ПИР Экспо 2026: встретили партнёров, прорабатываем новые решения',
    video: 'assets/news/pir-expo-2026.mp4',
    poster: 'assets/news/pir-expo-2026.jpg',
    text: [
      'Наша команда побывала на 29-й выставке «ПИР Экспо» в «Крокус Экспо» — главном событии индустрии гостеприимства.',
      'В этом году — 40 000+ кв. метров, 700+ участников и 400+ мероприятий. Главная тема: как бизнесу расти при растущих расходах и нехватке кадров. Автоматика с отчётным контролем и эффективная химия как раз решают в том числе эту задачу.',
      'С полей: встретили давних партнёров, обсудили новые тренды и планы. Познакомились с игроками рынка, включая азиатских производителей. Отдельно отметили направление «ПИР-Отель»: сервис, новинки, ИИ, развлечения — главный приток туристического потока и капитала в бизнес.',
      'Выставка подтвердила: рынок HoReCa движется к эффективности и автоматизации. А наши решения — в этом тренде: они уже сформированы и показывают отличные результаты в работе ☝️',
      'С уважением к вашему бизнесу,\nкоманда Дистрклин'
    ]
  },
  {
    id: 'cleanexpo-2026',
    tag: 'Выставка',
    title: 'CleanExpo: роботы-автоматы и инженеры КИПиА — кто кого или симбиоз верного решения?',
    video: 'assets/news/cleanexpo-2026.mp4',
    poster: 'assets/news/cleanexpo-2026.jpg',
    text: [
      'Наша команда посетила CleanExpo Moscow. День насыщенный: встретили партнёров, обменялись кейсами, завели новые знакомства.',
      'Главная тема — роботизация. На «Робот-Арене» показывали машины, автоматы и роботов для уборки и поддержания чистоты в действии. Рынок роботов-клинеров и автоматики в России растёт примерно на 25% в год, а подписка RaaS делает их доступнее: от 100 тыс. ₽ в месяц вместо 2,5 млн ₽ за покупку.',
      'Но вот что важно: робот не работает в вакууме. Любая автоматизация — это не только «умная техника», но и точные процессы, программно заданные человеком.',
      'К примеру, робот-поломойка сам не рассчитает, сколько концентрата нужно на конкретную площадь, и не определит тип загрязнения, сезонность, вид изделия и т.п. Здесь и начинается совместная сложная работа: запись кодированных программ, автоматические системы смешивания, которые мы настраиваем и задаём в машины (прошивка). Без перерасхода, без человеческого фактора, без простоев, без порчи имущества заказчиков — потребителей чистоты рынка B2B.',
      'Вывод простой: будущее — за комплексной автоматизацией. Робот моет, инженер сервисной команды контролирует и управляет. «Дистрклин» уже сегодня выстраивает эту цепочку для наших клиентов.',
      'Будущее уже тут, и оно безупречно чистое!',
      'Дистрклин: там, где чистота встречается с технологиями.'
    ]
  }
];

(function () {
  'use strict';
  var grid = document.querySelector('[data-news]');
  if (!grid) return;
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var play = '<span class="ncard__play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5L8 5.5Z" fill="currentColor"/></svg></span>';

  grid.innerHTML = window.NEWS.slice(0, 3).map(function (n) {
    return '<article class="ncard">' +
      '<button type="button" class="ncard__link" data-news-open="' + n.id + '" aria-label="Читать полностью: ' + esc(n.title) + '"></button>' +
      '<div class="ncard__media"><img src="' + n.poster + '" alt="" loading="lazy">' + (n.video ? play : '') + '<span class="ncard__tag">' + esc(n.tag) + '</span></div>' +
      '<div class="ncard__body"><h3 class="ncard__title">' + esc(n.title) + '</h3>' +
      '<p class="ncard__text">' + esc(n.text[0]) + '</p>' +
      '<span class="ncard__more">Читать полностью<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m0 0-5-5m5 5-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></span></div>' +
    '</article>';
  }).join('');

  // Окно с полной новостью
  var modal = document.querySelector('.nmodal');
  var body = modal.querySelector('.nmodal__body');
  var last = null;
  function open(id) {
    var n = window.NEWS.filter(function (x) { return x.id === id; })[0]; if (!n) return;
    last = document.activeElement;
    var max = (window.CONTACTS && window.CONTACTS.max) || '#';
    body.innerHTML =
      (n.video ? '<div class="nmodal__media"><video src="' + n.video + '" poster="' + n.poster + '" controls playsinline autoplay></video></div>'
               : '<div class="nmodal__media nmodal__media--photo"><img src="' + n.poster + '" alt=""></div>') +
      '<div class="nmodal__info"><span class="ncard__tag ncard__tag--inline">' + esc(n.tag) + '</span>' +
      '<h2 class="nmodal__title" id="nmodal-title">' + esc(n.title) + '</h2>' +
      n.text.map(function (p, i) {
        var html = '<p>' + esc(p).replace(/\n/g, '<br>') + '</p>';
        if (n.compare && i === (n.compareAfter || 0)) {
          html += '<div class="ncompare">' +
            '<figure><img src="' + n.compare[0] + '" alt="До обработки" loading="lazy"><figcaption>До</figcaption></figure>' +
            '<figure><img src="' + n.compare[1] + '" alt="После обработки" loading="lazy"><figcaption class="is-after">После</figcaption></figure>' +
          '</div>';
        }
        return html;
      }).join('') +
      '<a class="btn btn--max" href="' + max + '" target="_blank" rel="noopener">Больше новостей в MAX</a></div>';
    modal.hidden = false;
    document.documentElement.classList.add('modal-open');
    modal.querySelector('.nmodal__close').focus();
  }
  function close() {
    var v = body.querySelector('video'); if (v) v.pause();
    body.innerHTML = '';
    modal.hidden = true;
    document.documentElement.classList.remove('modal-open');
    if (last) last.focus();
  }
  grid.addEventListener('click', function (e) { var b = e.target.closest('[data-news-open]'); if (b) open(b.dataset.newsOpen); });
  modal.addEventListener('click', function (e) { if (e.target === modal || e.target.closest('.nmodal__close')) close(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !modal.hidden) close(); });

  // Кнопка «Все новости в MAX» в заголовке блока
  document.querySelectorAll('[data-contact="max-news"]').forEach(function (a) {
    if (window.CONTACTS && window.CONTACTS.max) a.href = window.CONTACTS.max;
  });
})();
