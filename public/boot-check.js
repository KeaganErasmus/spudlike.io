// Boot watchdog (plain script, runs before the app module). If the app never mounts, for example because a
// module failed to load, show a visible message instead of a blank page. Must not depend on the app's code.
(function () {
  var errors = [];
  window.addEventListener('error', function (e) {
    errors.push(e.message || (e.error && e.error.message) || 'Unknown error');
  });
  window.addEventListener('unhandledrejection', function (e) {
    errors.push(String((e.reason && e.reason.message) || e.reason));
  });
  setTimeout(function () {
    var app = document.getElementById('app');
    if (!app || app.children.length > 0) return;
    var box = document.createElement('div');
    box.className = 'boot-fail';
    // Inline styles: the app's stylesheet may not have loaded if the app failed to start.
    box.style.cssText =
      'position:fixed;inset:0;z-index:100;display:flex;flex-direction:column;align-items:center;justify-content:center;' +
      'gap:8px;padding:16px;background:#3b2a1a;color:#fbeed6;font-family:system-ui,sans-serif;text-align:center';
    box.innerHTML =
      '<h1>🥔 Spudlike failed to start</h1>' +
      '<p>Try reloading the page. Your save is stored in this browser and has not been deleted.</p>' +
      '<p>If you are running the dev server, restart it with <code>npm run dev</code> and reload.</p>' +
      '<pre></pre><button type="button">Reload</button>';
    box.querySelector('pre').style.cssText =
      'white-space:pre-wrap;max-width:640px;max-height:40vh;overflow:auto;background:rgba(0,0,0,.35);padding:10px;border-radius:8px;text-align:left';
    box.querySelector('pre').textContent = errors.length ? errors.join('\n') : 'No error was reported (the app did not mount).';
    box.querySelector('button').onclick = function () {
      location.reload();
    };
    document.body.appendChild(box);
  }, 6000);
})();
