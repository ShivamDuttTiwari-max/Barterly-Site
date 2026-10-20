// Web account deletion: sign in, confirm, then delete photos and the account.
(function () {
  'use strict';
  var cfg = window.BARTERLY_CONFIG || {};
  var $ = function (id) { return document.getElementById(id); };

  function show(el, text, kind) {
    el.textContent = text;
    el.className = 'msg ' + (kind || 'error');
    el.hidden = !text;
  }
  function busy(btn, on, label) {
    btn.disabled = on;
    if (label) btn.textContent = label;
  }
  function friendly(error) {
    var m = String((error && error.message) || error || '').toLowerCase();
    if (m.indexOf('invalid login') >= 0 || m.indexOf('invalid credentials') >= 0) return 'That email and password don’t match. If you signed up with Google, use Option 3 below.';
    if (m.indexOf('not confirmed') >= 0) return 'Please confirm your email first, or use Option 3 below.';
    if (m.indexOf('failed to fetch') >= 0 || m.indexOf('network') >= 0) return 'Can’t reach Barterly. Check your internet connection and try again.';
    return 'Something went wrong: ' + ((error && error.message) || error) + '. Please try again, or use Option 3 below.';
  }

  if (!window.supabase || !cfg.supabaseUrl) {
    show($('signin-msg'), 'This page couldn’t load. Please refresh, or use Option 3 below.');
    return;
  }

  // Keep the sign-in only for this browser tab, and don't reuse an old one.
  var client = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  var userId = null;

  $('signin-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    var email = $('email').value.trim();
    var password = $('password').value;
    if (!email || !password) return show($('signin-msg'), 'Enter your email and password.');
    show($('signin-msg'), '');
    busy($('signin-btn'), true, 'Signing in…');
    try {
      var res = await client.auth.signInWithPassword({ email: email, password: password });
      if (res.error) throw res.error;
      userId = res.data.user.id;
      $('who').textContent = res.data.user.email;
      $('step-signin').hidden = true;
      $('step-confirm').hidden = false;
      $('confirm-text').focus();
    } catch (err) {
      show($('signin-msg'), friendly(err));
    } finally {
      busy($('signin-btn'), false, 'Sign in');
    }
  });

  async function listMyFiles(bucket, folder, depth) {
    var res = await client.storage.from(bucket).list(folder, { limit: 1000 });
    if (res.error) throw res.error;
    var paths = [];
    for (var i = 0; i < (res.data || []).length; i++) {
      var entry = res.data[i];
      var path = folder + '/' + entry.name;
      if (entry.id === null) {
        if (depth < 3) paths = paths.concat(await listMyFiles(bucket, path, depth + 1));
      } else {
        paths.push(path);
      }
    }
    return paths;
  }

  $('delete-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    if ($('confirm-text').value.trim().toUpperCase() !== 'DELETE') {
      return show($('delete-msg'), 'Type DELETE in the box to confirm.');
    }
    var btn = $('delete-btn');
    $('cancel-btn').disabled = true;
    try {
      busy(btn, true, 'Deleting your photos…');
      var buckets = ['item-images', 'avatars'];
      for (var b = 0; b < buckets.length; b++) {
        var paths = await listMyFiles(buckets[b], userId, 0);
        for (var i = 0; i < paths.length; i += 100) {
          var rm = await client.storage.from(buckets[b]).remove(paths.slice(i, i + 100));
          if (rm.error) throw rm.error;
        }
      }
      busy(btn, true, 'Deleting your account…');
      var del = await client.rpc('delete_my_account');
      if (del.error) throw del.error;
      await client.auth.signOut({ scope: 'local' });
      $('step-confirm').hidden = true;
      $('step-done').hidden = false;
    } catch (err) {
      show($('delete-msg'), friendly(err));
      busy(btn, false, 'Delete my account permanently');
      $('cancel-btn').disabled = false;
    }
  });

  $('cancel-btn').addEventListener('click', async function () {
    await client.auth.signOut({ scope: 'local' });
    userId = null;
    $('password').value = '';
    $('confirm-text').value = '';
    show($('delete-msg'), '');
    $('step-confirm').hidden = true;
    $('step-signin').hidden = false;
  });
})();
