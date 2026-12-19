window.dataLayer = window.dataLayer || [];
window.dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });
(function () {
  try {
    var q = location.search;
    if (/[?&]noanalytics\b/.test(q)) { localStorage.setItem('ll_no_analytics', '1'); }
    if (/[?&]analytics\b/.test(q)) { localStorage.removeItem('ll_no_analytics'); }
    if (localStorage.getItem('ll_no_analytics') === '1') { return; }
  } catch (e) {}
  var s = document.createElement('script');
  s.async = true;
  s.src = 'https://www.googletagmanager.com/gtm.js?id=GTM-N4G545W6';
  document.head.appendChild(s);
})();
