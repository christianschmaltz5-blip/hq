// Sidebar drawer toggle for the <=640px breakpoint.
(function(){
  document.addEventListener('DOMContentLoaded', function(){
    var btn = document.getElementById('hamburger');
    var backdrop = document.getElementById('sidebarBackdrop');
    if(!btn) return;
    function close(){ document.body.classList.remove('sidebar-open'); }
    btn.addEventListener('click', function(){ document.body.classList.toggle('sidebar-open'); });
    if(backdrop) backdrop.addEventListener('click', close);
    document.querySelectorAll('.sidebar .nav-item').forEach(function(el){
      el.addEventListener('click', close);
    });
  });
})();
// Installable app + fast repeat loads (see ../../sw.js).
if ('serviceWorker' in navigator) window.addEventListener('load', function(){ navigator.serviceWorker.register('sw.js').catch(function(){}); });
// Phones: tag tables that overflow their container so shell.css can show each row as a card.
(function(){
  var mq = window.matchMedia('(max-width:640px)'), timer;
  function run(){
    document.querySelectorAll('table.comps-table,table.dtbl,table.rtbl,table.pm-table').forEach(function(t){
      if(!mq.matches){ t.classList.remove('stack'); return; }
      if(t.classList.contains('stack')) return;
      var box = t.parentElement; if(!box || !t.offsetParent) return;
      if(t.scrollWidth <= box.clientWidth + 2) return;
      var heads = Array.prototype.map.call(t.querySelectorAll('thead th'), function(h){ return h.textContent.trim(); });
      if(!heads.length) return;
      t.querySelectorAll('tbody tr').forEach(function(tr){ Array.prototype.forEach.call(tr.children, function(td, i){ if(td.tagName !== 'TD') return; td.setAttribute('data-label', heads[i] || '');
        if(!td.querySelector(':scope > .sv')){ var sv = document.createElement('span'); sv.className = 'sv'; while(td.firstChild) sv.appendChild(td.firstChild); td.appendChild(sv); } }); });
      t.classList.add('stack');
    });
  }
  function later(){ clearTimeout(timer); timer = setTimeout(run, 150); }
  document.addEventListener('DOMContentLoaded', function(){ run(); new MutationObserver(later).observe(document.body, {childList:true, subtree:true}); });
  window.addEventListener('resize', later);
  document.addEventListener('click', later, true);   // a tab switch reveals tables that were hidden when the page rendered
})();
