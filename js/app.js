/**
 * ESE Tracker - Main UI Controller
 */
(function () {
  'use strict';

  var Streak = window.ESEStreak;
  var Storage = window.ESEStorage;

  var WEEKDAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var STATUS_LABELS = {
    not_started: 'Not started',
    studying: 'Studying',
    revised: 'Revised'
  };
  var STATUS_NEXT = {
    not_started: 'studying',
    studying: 'revised',
    revised: 'not_started'
  };

  var data = Storage.loadData();
  var activeScreen = 'today';
  var selectedDayOffset = 0; // 0 = Today, -1 = Yesterday
  var mistakeFilter = 'all';
  var expandedSubjects = new Set();
  var timerInterval = null;
  var toastTimeout = null;

  // --- Helpers ---
  function $(id) {
    return document.getElementById(id);
  }

  function getTodayKey() {
    return Streak.toLocalDateKey(new Date());
  }

  function getSelectedDateKey() {
    return Streak.addDays(getTodayKey(), selectedDayOffset);
  }

  function formatDurationHMS(totalSeconds) {
    var sec = Math.max(0, Math.floor(totalSeconds));
    var h = Math.floor(sec / 3600);
    var m = Math.floor((sec % 3600) / 60);
    var s = sec % 60;
    return (
      String(h).padStart(2, '0') +
      ':' +
      String(m).padStart(2, '0') +
      ':' +
      String(s).padStart(2, '0')
    );
  }

  function formatHoursMinutes(totalSeconds) {
    var mins = Math.floor(Math.max(0, totalSeconds) / 60);
    var h = Math.floor(mins / 60);
    var m = mins % 60;
    return h + 'h ' + m + 'm';
  }

  function formatPrettyDate(dateKey) {
    var d = Streak.parseLocalDateKey(dateKey);
    var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    return WEEKDAY_SHORT[d.getDay()] + ', ' + d.getDate() + ' ' + months[d.getMonth()] + ' ' + d.getFullYear();
  }

  function showToast(message) {
    var el = $('toast');
    el.textContent = message;
    el.classList.remove('hidden');
    if (toastTimeout) clearTimeout(toastTimeout);
    toastTimeout = setTimeout(function () {
      el.classList.add('hidden');
    }, 2600);
  }

  function persistAndRefreshStreaks() {
    var stats = Streak.calculateStreaks({
      logs: data.logs,
      settings: data.settings,
      plan: data.plan,
      storedLongestStreak: data.longestStreak,
      todayKey: getTodayKey()
    });
    if (stats.longestStreak > data.longestStreak) {
      data.longestStreak = stats.longestStreak;
    }
    Storage.saveData(data);
    return stats;
  }

  function ensureLogEntry(dateKey) {
    if (!data.logs[dateKey]) {
      data.logs[dateKey] = { seconds: 0, questions: 0, done: false };
    }
    return data.logs[dateKey];
  }

  function updateLogForDate(dateKey, updater) {
    var todayKey = getTodayKey();
    if (!Streak.canLogDate(dateKey, todayKey)) {
      showToast('Only today and yesterday can be logged.');
      return false;
    }
    var entry = ensureLogEntry(dateKey);
    updater(entry);
    entry.seconds = Math.max(0, Math.floor(entry.seconds || 0));
    entry.questions = Math.max(0, Math.floor(entry.questions || 0));
    persistAndRefreshStreaks();
    return true;
  }

  // --- Timer Logic ---
  function getTimerElapsedMs() {
    var ts = data.timerState;
    if (ts.running && typeof ts.startedAtMs === 'number') {
      return ts.elapsedMs + Math.max(0, Date.now() - ts.startedAtMs);
    }
    return ts.elapsedMs || 0;
  }

  function renderTimerDisplayOnly() {
    var elapsedSec = Math.floor(getTimerElapsedMs() / 1000);
    $('timer-display').textContent = formatDurationHMS(elapsedSec);
    var running = !!data.timerState.running;
    $('btn-timer-toggle').textContent = running ? 'Pause' : elapsedSec > 0 ? 'Resume' : 'Start';
    $('timer-status-badge').textContent = running ? 'Running' : 'Paused';
    $('timer-status-badge').className = 'pill ' + (running ? 'pill-emerald' : 'pill-slate');
  }

  function startTimerTick() {
    if (timerInterval) clearInterval(timerInterval);
    if (data.timerState.running) {
      timerInterval = setInterval(renderTimerDisplayOnly, 500);
    }
  }

  function toggleTimer() {
    if (data.timerState.running) {
      data.timerState.elapsedMs = getTimerElapsedMs();
      data.timerState.running = false;
      data.timerState.startedAtMs = null;
    } else {
      data.timerState.startedAtMs = Date.now();
      data.timerState.running = true;
      data.timerState.topic = $('timer-topic-input').value.trim();
    }
    Storage.saveData(data);
    startTimerTick();
    renderTimerDisplayOnly();
  }

  function saveTimerToToday() {
    var totalSeconds = Math.floor(getTimerElapsedMs() / 1000);
    if (totalSeconds < 1) {
      showToast('Start the timer first before saving.');
      return;
    }
    var todayKey = getTodayKey();
    var planTopics = data.plan
      .filter(function (p) { return p.date === todayKey && !p.isRest; })
      .map(function (p) { return p.topic; })
      .join(', ');
    var topicLabel = $('timer-topic-input').value.trim() || planTopics || 'Study session';

    updateLogForDate(todayKey, function (entry) {
      entry.seconds += totalSeconds;
    });

    data.timerSessions.unshift({
      id: Storage.makeId('sess'),
      date: todayKey,
      topic: topicLabel,
      durationSeconds: totalSeconds,
      endedAt: new Date().toISOString()
    });

    // Reset clock display only (never deletes saved logs)
    data.timerState = { running: false, startedAtMs: null, elapsedMs: 0, topic: '' };
    $('timer-topic-input').value = '';
    persistAndRefreshStreaks();
    startTimerTick();
    selectedDayOffset = 0;
    renderAll();
    showToast('Saved ' + formatDurationHMS(totalSeconds) + ' to Today!');
  }

  function resetTimerClock() {
    if (getTimerElapsedMs() === 0 && !data.timerState.running) return;
    data.timerState = { running: false, startedAtMs: null, elapsedMs: 0, topic: '' };
    Storage.saveData(data);
    startTimerTick();
    renderTimerDisplayOnly();
    showToast('Timer clock reset (saved study logs kept).');
  }

  function deleteTimerSession(sessionId) {
    var idx = data.timerSessions.findIndex(function (s) { return s.id === sessionId; });
    if (idx === -1) return;
    var sess = data.timerSessions[idx];
    if (!window.confirm('Delete this saved session (' + formatDurationHMS(sess.durationSeconds) + ')?')) {
      return;
    }
    data.timerSessions.splice(idx, 1);
    if (data.logs[sess.date]) {
      data.logs[sess.date].seconds = Math.max(0, data.logs[sess.date].seconds - sess.durationSeconds);
    }
    persistAndRefreshStreaks();
    renderAll();
    showToast('Session deleted.');
  }

  // --- Screen 1: Today ---
  function renderTodayScreen(streakStats) {
    var todayKey = getTodayKey();
    var targetKey = getSelectedDateKey();
    var log = data.logs[targetKey] || { seconds: 0, questions: 0, done: false };
    var mins = Streak.getLogMinutes(log);
    var remSec = (log.seconds || 0) % 60;
    var isRest = Streak.isRestDay(targetKey, data.settings, data.plan);
    var qualified = Streak.isDayQualified(log);

    $('btn-day-today').classList.toggle('active', selectedDayOffset === 0);
    $('btn-day-yesterday').classList.toggle('active', selectedDayOffset === -1);
    $('today-date-label').textContent = formatPrettyDate(targetKey);

    // Streaks
    $('stat-current-streak').textContent =
      streakStats.currentStreak + (streakStats.currentStreak === 1 ? ' day' : ' days');
    $('stat-longest-streak').textContent =
      streakStats.longestStreak + (streakStats.longestStreak === 1 ? ' day' : ' days');

    var restNames = (data.settings.restDays || []).map(function (d) { return WEEKDAY_SHORT[d]; });
    $('stat-rest-hint').textContent = 'Rest: ' + (restNames.length ? restNames.join(', ') : 'None');
    $('stat-streak-hint').textContent = streakStats.todayIsRest
      ? 'Today is a Rest day'
      : streakStats.todayQualified
        ? 'Today counted ✓'
        : '20+ min or 3+ Qs';

    // Planned topics for selected day
    var dayPlan = data.plan.filter(function (item) { return item.date === targetKey; });
    var badge = $('planned-badge');
    var titleEl = $('today-topic-title');
    var timeEl = $('today-topic-time');

    if (dayPlan.length > 0) {
      var nonRest = dayPlan.filter(function (p) { return !p.isRest; });
      if (nonRest.length === 0) {
        badge.textContent = 'Rest Day';
        badge.className = 'pill pill-cyan';
        titleEl.textContent = 'Rest & Recharge';
        timeEl.textContent = 'Rest days neither add to nor break your streak.';
      } else {
        badge.textContent = selectedDayOffset === 0 ? "Today's Topic" : "Yesterday's Topic";
        badge.className = 'pill pill-amber';
        titleEl.textContent = nonRest.map(function (p) { return p.topic; }).join(' • ');
        var times = nonRest.map(function (p) { return p.time; }).filter(Boolean);
        timeEl.textContent = times.length ? 'Time: ' + times.join(', ') : 'No time slot set';
      }
    } else if (isRest) {
      badge.textContent = 'Rest Day';
      badge.className = 'pill pill-cyan';
      titleEl.textContent = 'Weekly Rest Day';
      timeEl.textContent = 'Rest days neither add to nor break your streak.';
    } else {
      badge.textContent = 'Open Day';
      badge.className = 'pill pill-slate';
      titleEl.textContent = 'No topic scheduled';
      timeEl.textContent = 'Add a topic in Plan or log extra study below.';
    }

    // Done button
    var doneBtn = $('btn-mark-done');
    doneBtn.classList.toggle('is-done', !!log.done);
    doneBtn.textContent = log.done ? 'Done ✓' : 'Done';

    // Qualification status
    var statusEl = $('today-qualify-status');
    if (isRest) {
      statusEl.textContent = 'Rest day — study logged here still counts in your total hours.';
      statusEl.className = 'status-line';
    } else if (qualified) {
      statusEl.textContent = 'Streak requirement met! (' + mins + 'm studied, ' + log.questions + ' Qs)';
      statusEl.className = 'status-line qualified';
    } else {
      var needMin = Math.max(0, 20 - mins);
      var needQ = Math.max(0, 3 - log.questions);
      statusEl.textContent =
        'Need ' + needMin + ' more min OR ' + needQ + ' more Qs for this day to count.';
      statusEl.className = 'status-line';
    }

    // Timer card (always saves to Today)
    if (data.timerState.topic && !$('timer-topic-input').value) {
      $('timer-topic-input').value = data.timerState.topic;
    }
    renderTimerDisplayOnly();

    // Sessions for selected day
    var daySessions = data.timerSessions.filter(function (s) { return s.date === targetKey; });
    var sessionsWrap = $('today-sessions-wrap');
    sessionsWrap.innerHTML = '';
    if (daySessions.length > 0) {
      var heading = document.createElement('p');
      heading.className = 'muted-small';
      heading.textContent = 'Saved timer sessions (' + (selectedDayOffset === 0 ? 'Today' : 'Yesterday') + '):';
      sessionsWrap.appendChild(heading);

      daySessions.forEach(function (sess) {
        var row = document.createElement('div');
        row.className = 'session-item';

        var info = document.createElement('div');
        info.textContent = sess.topic + ' — ' + formatDurationHMS(sess.durationSeconds);

        var delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-small btn-danger';
        delBtn.textContent = 'Delete';
        delBtn.addEventListener('click', function () {
          deleteTimerSession(sess.id);
        });

        row.appendChild(info);
        row.appendChild(delBtn);
        sessionsWrap.appendChild(row);
      });
    }

    // Manual inputs
    $('input-minutes').value = mins;
    $('exact-time-sub').textContent = mins + 'm ' + remSec + 's total';
    $('input-questions').value = log.questions || 0;

    // Exam countdowns on Today screen
    renderExamsList($('today-exams-list'), false, todayKey);
  }

  function renderExamsList(container, allowDelete, todayKey) {
    container.innerHTML = '';
    var sorted = data.exams.slice().sort(function (a, b) {
      return a.date.localeCompare(b.date);
    });

    if (sorted.length === 0) {
      var empty = document.createElement('p');
      empty.className = 'muted-small';
      empty.textContent = 'No exam dates added yet.';
      container.appendChild(empty);
      return;
    }

    sorted.forEach(function (exam) {
      var daysLeft = Streak.diffDays(todayKey, exam.date);
      var row = document.createElement('div');
      row.className = 'exam-row';

      var left = document.createElement('div');
      var nameEl = document.createElement('div');
      nameEl.style.fontWeight = '700';
      nameEl.style.fontSize = '0.88rem';
      nameEl.textContent = exam.name;
      var dateEl = document.createElement('div');
      dateEl.className = 'muted-small';
      dateEl.textContent = formatPrettyDate(exam.date);
      left.appendChild(nameEl);
      left.appendChild(dateEl);

      var right = document.createElement('div');
      right.style.display = 'flex';
      right.style.alignItems = 'center';
      right.style.gap = '6px';

      var pill = document.createElement('span');
      pill.className = 'pill ' + (daysLeft >= 0 ? 'pill-cyan' : 'pill-slate');
      pill.textContent =
        daysLeft > 0 ? daysLeft + 'd left' : daysLeft === 0 ? 'Today!' : Math.abs(daysLeft) + 'd ago';
      right.appendChild(pill);

      if (allowDelete) {
        var del = document.createElement('button');
        del.type = 'button';
        del.className = 'btn btn-small btn-danger';
        del.textContent = 'Delete';
        del.addEventListener('click', function () {
          data.exams = data.exams.filter(function (e) { return e.id !== exam.id; });
          Storage.saveData(data);
          renderAll();
        });
        right.appendChild(del);
      }

      row.appendChild(left);
      row.appendChild(right);
      container.appendChild(row);
    });
  }

  function renderHeaderExamPill() {
    var todayKey = getTodayKey();
    var upcoming = data.exams
      .filter(function (e) { return e.date >= todayKey; })
      .sort(function (a, b) { return a.date.localeCompare(b.date); });
    if (upcoming.length > 0) {
      var days = Streak.diffDays(todayKey, upcoming[0].date);
      var shortName = upcoming[0].name.split('(')[0].trim();
      $('header-exam-text').textContent = shortName + ': ' + days + 'd';
    } else {
      $('header-exam-text').textContent = 'Set Exam';
    }
  }

  // --- Screen 2: Plan ---
  function renderPlanScreen() {
    var todayKey = getTodayKey();
    var sorted = data.plan.slice().sort(function (a, b) {
      return a.date.localeCompare(b.date);
    });

    $('plan-count-label').textContent = sorted.length + ' items';
    var list = $('plan-list');
    list.innerHTML = '';

    if (sorted.length === 0) {
      var empty = document.createElement('div');
      empty.className = 'card muted-small';
      empty.textContent = 'No study topics in your plan yet. Add one above!';
      list.appendChild(empty);
      return;
    }

    sorted.forEach(function (item) {
      var card = document.createElement('div');
      card.className =
        'item-card' +
        (item.date === todayKey ? ' is-today' : '') +
        (item.isRest ? ' is-rest' : '');

      var top = document.createElement('div');
      top.className = 'item-top';

      var info = document.createElement('div');
      var meta = document.createElement('div');
      meta.className = 'muted-small';
      meta.textContent = formatPrettyDate(item.date) + (item.time ? ' • ' + item.time : '');

      var title = document.createElement('div');
      title.style.fontWeight = '700';
      title.style.marginTop = '2px';
      title.textContent = item.isRest ? 'Rest Day' + (item.topic && item.topic !== 'Rest' ? ' — ' + item.topic : '') : item.topic;

      info.appendChild(meta);
      info.appendChild(title);

      var badge = document.createElement('span');
      if (item.date === todayKey) {
        badge.className = 'pill pill-amber';
        badge.textContent = 'Today';
      } else if (item.isRest) {
        badge.className = 'pill pill-cyan';
        badge.textContent = 'Rest';
      } else if (data.logs[item.date] && data.logs[item.date].done) {
        badge.className = 'pill pill-emerald';
        badge.textContent = 'Done';
      } else {
        badge.className = 'pill pill-slate';
        badge.textContent = 'Planned';
      }

      top.appendChild(info);
      top.appendChild(badge);

      var actions = document.createElement('div');
      actions.className = 'item-actions';

      var editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn btn-small btn-ghost';
      editBtn.textContent = 'Edit';
      editBtn.addEventListener('click', function () {
        $('plan-edit-id').value = item.id;
        $('plan-date').value = item.date;
        $('plan-time').value = item.time || '';
        $('plan-topic').value = item.topic || '';
        $('plan-is-rest').checked = !!item.isRest;
        $('plan-form-title').textContent = 'Edit Study Plan Item';
        $('btn-plan-submit').textContent = 'Save Changes';
        $('btn-plan-cancel').classList.remove('hidden');
        $('screen-plan').scrollIntoView({ behavior: 'smooth', block: 'start' });
      });

      var moveBtn = document.createElement('button');
      moveBtn.type = 'button';
      moveBtn.className = 'btn btn-small btn-ghost';
      moveBtn.textContent = 'Move';
      moveBtn.addEventListener('click', function () {
        $('move-plan-id').value = item.id;
        $('move-plan-date').value = item.date;
        $('move-topic-label').textContent = item.topic + ' (' + item.date + ')';
        $('modal-move-plan').classList.remove('hidden');
      });

      var delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-small btn-danger';
      delBtn.textContent = 'Delete';
      delBtn.addEventListener('click', function () {
        if (!window.confirm('Remove "' + item.topic + '" from your plan?')) return;
        data.plan = data.plan.filter(function (p) { return p.id !== item.id; });
        persistAndRefreshStreaks();
        renderAll();
      });

      actions.appendChild(editBtn);
      actions.appendChild(moveBtn);
      actions.appendChild(delBtn);

      card.appendChild(top);
      card.appendChild(actions);
      list.appendChild(card);
    });
  }

  function resetPlanForm() {
    $('plan-edit-id').value = '';
    $('plan-date').value = getTodayKey();
    $('plan-time').value = '';
    $('plan-topic').value = '';
    $('plan-is-rest').checked = false;
    $('plan-form-title').textContent = 'Add Study Plan Item';
    $('btn-plan-submit').textContent = 'Add to Plan';
    $('btn-plan-cancel').classList.add('hidden');
  }

  // --- Screen 3: Syllabus ---
  function renderSyllabusScreen() {
    var totalTopics = 0;
    var revisedCount = 0;
    var studyingCount = 0;

    data.syllabus.forEach(function (subj) {
      (subj.topics || []).forEach(function (t) {
        totalTopics++;
        if (t.status === 'revised') revisedCount++;
        else if (t.status === 'studying') studyingCount++;
      });
    });

    var pct = totalTopics > 0 ? Math.round((revisedCount / totalTopics) * 100) : 0;
    $('syllabus-summary-text').textContent =
      revisedCount + '/' + totalTopics + ' revised • ' + studyingCount + ' studying (' + pct + '%)';
    $('syllabus-progress-fill').style.width = pct + '%';

    var list = $('syllabus-list');
    list.innerHTML = '';

    data.syllabus.forEach(function (subj) {
      var topics = subj.topics || [];
      var subjRevised = topics.filter(function (t) { return t.status === 'revised'; }).length;
      var isOpen = expandedSubjects.has(subj.id);

      var card = document.createElement('div');
      card.className = 'subject-card';

      var header = document.createElement('button');
      header.type = 'button';
      header.className = 'subject-header';
      header.addEventListener('click', function () {
        if (expandedSubjects.has(subj.id)) {
          expandedSubjects.delete(subj.id);
        } else {
          expandedSubjects.add(subj.id);
        }
        renderSyllabusScreen();
      });

      var hLeft = document.createElement('div');
      var hTitle = document.createElement('div');
      hTitle.style.fontWeight = '700';
      hTitle.textContent = subj.name;
      var hSub = document.createElement('div');
      hSub.className = 'muted-small';
      hSub.textContent = subjRevised + ' / ' + topics.length + ' revised';
      hLeft.appendChild(hTitle);
      hLeft.appendChild(hSub);

      var arrow = document.createElement('span');
      arrow.className = 'pill pill-slate';
      arrow.textContent = isOpen ? 'Hide' : 'Open';

      header.appendChild(hLeft);
      header.appendChild(arrow);
      card.appendChild(header);

      if (isOpen) {
        var body = document.createElement('div');
        body.className = 'subject-body';

        var tools = document.createElement('div');
        tools.className = 'subject-tools';

        var renameBtn = document.createElement('button');
        renameBtn.type = 'button';
        renameBtn.className = 'btn btn-small btn-ghost';
        renameBtn.textContent = 'Rename Subject';
        renameBtn.addEventListener('click', function () {
          var next = window.prompt('Rename subject:', subj.name);
          if (next && next.trim()) {
            subj.name = next.trim();
            Storage.saveData(data);
            renderSyllabusScreen();
          }
        });

        var delSubjBtn = document.createElement('button');
        delSubjBtn.type = 'button';
        delSubjBtn.className = 'btn btn-small btn-danger';
        delSubjBtn.textContent = 'Delete Subject';
        delSubjBtn.addEventListener('click', function () {
          if (!window.confirm('Delete subject "' + subj.name + '" and all its topics?')) return;
          data.syllabus = data.syllabus.filter(function (s) { return s.id !== subj.id; });
          Storage.saveData(data);
          renderSyllabusScreen();
        });

        tools.appendChild(renameBtn);
        tools.appendChild(delSubjBtn);
        body.appendChild(tools);

        topics.forEach(function (topic) {
          var row = document.createElement('div');
          row.className = 'topic-row';

          var tTitle = document.createElement('span');
          tTitle.className = 'topic-title';
          tTitle.textContent = topic.title;

          var statusBtn = document.createElement('button');
          statusBtn.type = 'button';
          statusBtn.className = 'status-chip status-' + topic.status;
          statusBtn.textContent = STATUS_LABELS[topic.status] || 'Not started';
          statusBtn.title = 'Tap to change status';
          statusBtn.addEventListener('click', function () {
            topic.status = STATUS_NEXT[topic.status] || 'not_started';
            Storage.saveData(data);
            renderSyllabusScreen();
          });

          var delTopicBtn = document.createElement('button');
          delTopicBtn.type = 'button';
          delTopicBtn.className = 'btn btn-small btn-ghost';
          delTopicBtn.textContent = '×';
          delTopicBtn.setAttribute('aria-label', 'Delete topic ' + topic.title);
          delTopicBtn.addEventListener('click', function () {
            subj.topics = subj.topics.filter(function (t) { return t.id !== topic.id; });
            Storage.saveData(data);
            renderSyllabusScreen();
          });

          row.appendChild(tTitle);
          row.appendChild(statusBtn);
          row.appendChild(delTopicBtn);
          body.appendChild(row);
        });

        var addTopicForm = document.createElement('form');
        addTopicForm.className = 'inline-form';
        var topicInput = document.createElement('input');
        topicInput.type = 'text';
        topicInput.className = 'input';
        topicInput.placeholder = 'Add topic to ' + subj.name + '...';
        topicInput.maxLength = 100;
        topicInput.required = true;
        var addBtn = document.createElement('button');
        addBtn.type = 'submit';
        addBtn.className = 'btn btn-small btn-primary';
        addBtn.textContent = '+ Topic';
        addTopicForm.appendChild(topicInput);
        addTopicForm.appendChild(addBtn);
        addTopicForm.addEventListener('submit', function (e) {
          e.preventDefault();
          var val = topicInput.value.trim();
          if (!val) return;
          subj.topics.push({
            id: Storage.makeId('topic'),
            title: val,
            status: 'not_started'
          });
          Storage.saveData(data);
          renderSyllabusScreen();
        });
        body.appendChild(addTopicForm);

        card.appendChild(body);
      }

      list.appendChild(card);
    });
  }

  // --- Screen 4: Mistakes ---
  function renderMistakesScreen() {
    var filtered = data.mistakes.filter(function (m) {
      if (mistakeFilter === 'pending') return !m.redone;
      if (mistakeFilter === 'redone') return !!m.redone;
      return true;
    });

    document.querySelectorAll('[data-mistake-filter]').forEach(function (btn) {
      btn.classList.toggle('active', btn.dataset.mistakeFilter === mistakeFilter);
    });
    $('mistakes-count-label').textContent = filtered.length + ' shown';

    var list = $('mistakes-list');
    list.innerHTML = '';

    if (filtered.length === 0) {
      var empty = document.createElement('div');
      empty.className = 'card muted-small';
      empty.textContent = 'No mistakes logged in this view.';
      list.appendChild(empty);
      return;
    }

    filtered.forEach(function (item) {
      var card = document.createElement('div');
      card.className = 'item-card mistake-card' + (item.redone ? ' is-redone' : '');

      var top = document.createElement('div');
      top.className = 'item-top';

      var left = document.createElement('div');
      var topicPill = document.createElement('span');
      topicPill.className = 'pill pill-amber';
      topicPill.textContent = item.topic;
      var qTitle = document.createElement('div');
      qTitle.style.fontWeight = '700';
      qTitle.style.marginTop = '4px';
      qTitle.textContent = item.question;
      var reasonEl = document.createElement('div');
      reasonEl.className = 'muted-small';
      reasonEl.style.marginTop = '2px';
      reasonEl.textContent = 'Reason: ' + item.reason + ' • ' + item.date;

      left.appendChild(topicPill);
      left.appendChild(qTitle);
      left.appendChild(reasonEl);

      top.appendChild(left);
      card.appendChild(top);

      var bottom = document.createElement('div');
      bottom.className = 'card-head';

      var label = document.createElement('label');
      label.className = 'mistake-check';
      var cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = !!item.redone;
      cb.addEventListener('change', function () {
        item.redone = cb.checked;
        Storage.saveData(data);
        renderMistakesScreen();
      });
      var cbText = document.createElement('span');
      cbText.textContent = item.redone ? 'Redone ✓' : 'Mark Redone';
      label.appendChild(cb);
      label.appendChild(cbText);

      var delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-small btn-danger';
      delBtn.textContent = 'Delete';
      delBtn.addEventListener('click', function () {
        if (!window.confirm('Delete this mistake entry?')) return;
        data.mistakes = data.mistakes.filter(function (m) { return m.id !== item.id; });
        Storage.saveData(data);
        renderMistakesScreen();
      });

      bottom.appendChild(label);
      bottom.appendChild(delBtn);
      card.appendChild(bottom);

      list.appendChild(card);
    });
  }

  // --- Screen 5: Progress ---
  function renderProgressScreen() {
    var todayKey = getTodayKey();
    var totalSeconds = 0;
    var totalQuestions = 0;
    var activeDays = 0;

    Object.keys(data.logs).forEach(function (key) {
      var entry = data.logs[key];
      totalSeconds += Streak.getLogSeconds(entry);
      totalQuestions += entry.questions || 0;
      if (!Streak.isRestDay(key, data.settings, data.plan) && Streak.isDayQualified(entry)) {
        activeDays++;
      }
    });

    $('prog-total-hours').textContent = formatHoursMinutes(totalSeconds);
    $('prog-total-questions').textContent = String(totalQuestions);
    $('prog-active-days').textContent = String(activeDays);

    // 12-week (84 days) calendar heatmap ending at end of current week (Saturday or Sunday-aligned)
    // Align grid so each column is 7 days (Sun..Sat) ending on the Saturday of today's week
    var todayWeekday = Streak.getWeekday(todayKey); // 0..6
    var endOfGrid = Streak.addDays(todayKey, 6 - todayWeekday);
    var startOfGrid = Streak.addDays(endOfGrid, -(12 * 7 - 1));

    var heatmap = $('heatmap-grid');
    heatmap.innerHTML = '';

    for (var col = 0; col < 12; col++) {
      var colEl = document.createElement('div');
      colEl.className = 'heatmap-col';

      for (var row = 0; row < 7; row++) {
        var offset = col * 7 + row;
        var cellDate = Streak.addDays(startOfGrid, offset);
        var cell = document.createElement('button');
        cell.type = 'button';

        if (cellDate > todayKey) {
          cell.className = 'heat-cell level-0';
          cell.style.opacity = '0.2';
          cell.disabled = true;
        } else {
          var log = data.logs[cellDate];
          var mins = Streak.getLogMinutes(log);
          var qs = log ? log.questions || 0 : 0;
          var isRest = Streak.isRestDay(cellDate, data.settings, data.plan);
          var qualified = Streak.isDayQualified(log);

          var level = 'level-0';
          if (isRest) level = 'level-rest';
          else if (mins >= 60 || qs >= 10) level = 'level-3';
          else if (qualified) level = 'level-2';
          else if (mins > 0 || qs > 0) level = 'level-1';

          cell.className = 'heat-cell ' + level + (cellDate === todayKey ? ' is-today' : '');
          cell.setAttribute('aria-label', cellDate + ': ' + mins + 'm, ' + qs + ' Qs');
          (function (dKey, dMins, dQs, dRest, dQual) {
            cell.addEventListener('click', function () {
              $('heatmap-detail').textContent =
                formatPrettyDate(dKey) +
                ': ' +
                dMins +
                ' min, ' +
                dQs +
                ' Qs' +
                (dRest ? ' (Rest day)' : dQual ? ' ✓ Counted' : '');
            });
          })(cellDate, mins, qs, isRest, qualified);
        }
        colEl.appendChild(cell);
      }
      heatmap.appendChild(colEl);
    }

    // Last 7 days bar chart
    var chart = $('weekly-chart');
    chart.innerHTML = '';
    var weekDays = [];
    var maxMins = 60;
    var weekTotalSecs = 0;

    for (var i = 6; i >= 0; i--) {
      var k = Streak.addDays(todayKey, -i);
      var l = data.logs[k];
      var secs = Streak.getLogSeconds(l);
      var m = Math.floor(secs / 60);
      weekTotalSecs += secs;
      if (m > maxMins) maxMins = m;
      weekDays.push({ key: k, mins: m, label: WEEKDAY_SHORT[Streak.getWeekday(k)] });
    }

    $('weekly-hours-total').textContent = (weekTotalSecs / 3600).toFixed(1) + ' hrs';
    weekDays.forEach(function (wd) {
      var colDiv = document.createElement('div');
      colDiv.className = 'bar-col';

      var valEl = document.createElement('span');
      valEl.className = 'bar-value';
      valEl.textContent = wd.mins >= 60 ? (wd.mins / 60).toFixed(1) + 'h' : wd.mins + 'm';

      var track = document.createElement('div');
      track.className = 'bar-track';
      var fill = document.createElement('div');
      fill.className = 'bar-fill';
      fill.style.height = Math.round((wd.mins / maxMins) * 100) + '%';
      track.appendChild(fill);

      var lbl = document.createElement('span');
      lbl.className = 'bar-label';
      lbl.textContent = wd.label;

      colDiv.appendChild(valEl);
      colDiv.appendChild(track);
      colDiv.appendChild(lbl);
      chart.appendChild(colDiv);
    });

    // Test Scores
    var testsList = $('tests-list');
    testsList.innerHTML = '';
    var sortedTests = data.tests.slice().sort(function (a, b) {
      return b.date.localeCompare(a.date);
    });

    if (sortedTests.length === 0) {
      var noTests = document.createElement('p');
      noTests.className = 'muted-small';
      noTests.textContent = 'No test scores added yet.';
      testsList.appendChild(noTests);
    } else {
      sortedTests.forEach(function (t) {
        var row = document.createElement('div');
        row.className = 'exam-row';
        var pct = t.maxScore > 0 ? Math.round((t.score / t.maxScore) * 100) : 0;

        var left = document.createElement('div');
        var name = document.createElement('div');
        name.style.fontWeight = '700';
        name.style.fontSize = '0.88rem';
        name.textContent = t.title;
        var sub = document.createElement('div');
        sub.className = 'muted-small';
        sub.textContent = formatPrettyDate(t.date);
        left.appendChild(name);
        left.appendChild(sub);

        var right = document.createElement('div');
        right.style.display = 'flex';
        right.style.alignItems = 'center';
        right.style.gap = '6px';

        var scorePill = document.createElement('span');
        scorePill.className = 'pill ' + (pct >= 60 ? 'pill-emerald' : 'pill-amber');
        scorePill.textContent = t.score + '/' + t.maxScore + ' (' + pct + '%)';

        var del = document.createElement('button');
        del.type = 'button';
        del.className = 'btn btn-small btn-danger';
        del.textContent = 'Delete';
        del.addEventListener('click', function () {
          if (!window.confirm('Delete test score "' + t.title + '"?')) return;
          data.tests = data.tests.filter(function (x) { return x.id !== t.id; });
          Storage.saveData(data);
          renderProgressScreen();
        });

        right.appendChild(scorePill);
        right.appendChild(del);
        row.appendChild(left);
        row.appendChild(right);
        testsList.appendChild(row);
      });
    }

    // Permanent Daily Study Time History
    var historyEl = $('daily-log-history');
    historyEl.innerHTML = '';
    var logKeys = Object.keys(data.logs)
      .filter(function (k) {
        var e = data.logs[k];
        return e && (e.seconds > 0 || e.questions > 0 || e.done);
      })
      .sort()
      .reverse();

    if (logKeys.length === 0) {
      var noLogs = document.createElement('p');
      noLogs.className = 'muted-small';
      noLogs.textContent = 'No study time logged yet. Start the timer or log minutes on Today.';
      historyEl.appendChild(noLogs);
    } else {
      logKeys.forEach(function (k) {
        var e = data.logs[k];
        var row = document.createElement('div');
        row.className = 'exam-row';

        var left = document.createElement('div');
        var dateTitle = document.createElement('div');
        dateTitle.style.fontWeight = '700';
        dateTitle.style.fontSize = '0.86rem';
        dateTitle.textContent = formatPrettyDate(k);
        var details = document.createElement('div');
        details.className = 'muted-small';
        details.textContent =
          formatDurationHMS(e.seconds) + ' studied • ' + (e.questions || 0) + ' Qs';
        left.appendChild(dateTitle);
        left.appendChild(details);

        var delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-small btn-danger';
        delBtn.textContent = 'Delete';
        delBtn.addEventListener('click', function () {
          if (!window.confirm('Delete saved study log for ' + k + '?')) return;
          delete data.logs[k];
          data.timerSessions = data.timerSessions.filter(function (s) { return s.date !== k; });
          persistAndRefreshStreaks();
          renderAll();
          showToast('Deleted log for ' + k);
        });

        row.appendChild(left);
        row.appendChild(delBtn);
        historyEl.appendChild(row);
      });
    }
  }

  // --- Settings Modal ---
  function renderSettingsModal() {
    var picker = $('rest-days-picker');
    picker.innerHTML = '';
    WEEKDAY_SHORT.forEach(function (name, idx) {
      var btn = document.createElement('button');
      btn.type = 'button';
      var isActive = (data.settings.restDays || []).indexOf(idx) !== -1;
      btn.className = 'day-chip' + (isActive ? ' active' : '');
      btn.textContent = name;
      btn.addEventListener('click', function () {
        var list = data.settings.restDays || [];
        var pos = list.indexOf(idx);
        if (pos === -1) list.push(idx);
        else list.splice(pos, 1);
        data.settings.restDays = list;
        persistAndRefreshStreaks();
        renderSettingsModal();
        renderAll();
      });
      picker.appendChild(btn);
    });

    renderExamsList($('settings-exams-list'), true, getTodayKey());
  }

  function openSettingsModal() {
    renderSettingsModal();
    $('modal-settings').classList.remove('hidden');
  }

  // --- Navigation & Master Render ---
  function switchScreen(screenName) {
    activeScreen = screenName;
    document.querySelectorAll('.screen').forEach(function (el) {
      el.classList.toggle('active', el.id === 'screen-' + screenName);
    });
    document.querySelectorAll('.nav-btn').forEach(function (btn) {
      btn.classList.toggle('active', btn.dataset.screen === screenName);
    });
    renderAll();
  }

  function renderAll() {
    var stats = persistAndRefreshStreaks();
    renderHeaderExamPill();
    if (activeScreen === 'today') renderTodayScreen(stats);
    else if (activeScreen === 'plan') renderPlanScreen();
    else if (activeScreen === 'syllabus') renderSyllabusScreen();
    else if (activeScreen === 'mistakes') renderMistakesScreen();
    else if (activeScreen === 'progress') renderProgressScreen();
  }

  // --- Event Bindings ---
  function bindEvents() {
    // Bottom nav
    document.querySelectorAll('.nav-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchScreen(btn.dataset.screen);
      });
    });

    // Today / Yesterday switcher
    $('btn-day-today').addEventListener('click', function () {
      selectedDayOffset = 0;
      renderAll();
    });
    $('btn-day-yesterday').addEventListener('click', function () {
      selectedDayOffset = -1;
      renderAll();
    });

    // Done button
    $('btn-mark-done').addEventListener('click', function () {
      var targetKey = getSelectedDateKey();
      var nextDone = false;
      updateLogForDate(targetKey, function (entry) {
        entry.done = !entry.done;
        nextDone = entry.done;
      });
      renderAll();
      if (nextDone) {
        var entry = data.logs[targetKey];
        if (!Streak.isDayQualified(entry) && !Streak.isRestDay(targetKey, data.settings, data.plan)) {
          showToast('Marked done! Remember: 20+ min or 3+ Qs needed for streak.');
        } else {
          showToast('Marked done!');
        }
      }
    });

    // Timer controls
    $('btn-timer-toggle').addEventListener('click', toggleTimer);
    $('btn-timer-save').addEventListener('click', saveTimerToToday);
    $('btn-timer-reset').addEventListener('click', resetTimerClock);
    $('timer-topic-input').addEventListener('input', function () {
      data.timerState.topic = $('timer-topic-input').value;
      Storage.saveData(data);
    });

    // Minutes steppers & input
    function adjustMinutes(delta) {
      updateLogForDate(getSelectedDateKey(), function (entry) {
        entry.seconds = Math.max(0, entry.seconds + delta * 60);
      });
      renderAll();
    }
    $('btn-min-minus').addEventListener('click', function () { adjustMinutes(-5); });
    $('btn-min-plus').addEventListener('click', function () { adjustMinutes(5); });
    $('btn-min-plus15').addEventListener('click', function () { adjustMinutes(15); });
    $('input-minutes').addEventListener('change', function () {
      var val = Math.max(0, parseInt($('input-minutes').value, 10) || 0);
      updateLogForDate(getSelectedDateKey(), function (entry) {
        var rem = entry.seconds % 60;
        entry.seconds = val * 60 + rem;
      });
      renderAll();
    });

    // Questions steppers & input
    function adjustQuestions(delta) {
      updateLogForDate(getSelectedDateKey(), function (entry) {
        entry.questions = Math.max(0, entry.questions + delta);
      });
      renderAll();
    }
    $('btn-q-minus').addEventListener('click', function () { adjustQuestions(-1); });
    $('btn-q-plus').addEventListener('click', function () { adjustQuestions(1); });
    $('btn-q-plus5').addEventListener('click', function () { adjustQuestions(5); });
    $('input-questions').addEventListener('change', function () {
      var val = Math.max(0, parseInt($('input-questions').value, 10) || 0);
      updateLogForDate(getSelectedDateKey(), function (entry) {
        entry.questions = val;
      });
      renderAll();
    });

    // Plan form
    $('plan-date').value = getTodayKey();
    $('form-plan').addEventListener('submit', function (e) {
      e.preventDefault();
      var editId = $('plan-edit-id').value;
      var date = $('plan-date').value;
      var time = $('plan-time').value.trim();
      var topic = $('plan-topic').value.trim();
      var isRest = $('plan-is-rest').checked;
      if (!date || !topic) return;

      if (editId) {
        var existing = data.plan.find(function (p) { return p.id === editId; });
        if (existing) {
          existing.date = date;
          existing.time = time;
          existing.topic = topic;
          existing.isRest = isRest;
        }
        showToast('Plan item updated.');
      } else {
        data.plan.push({
          id: Storage.makeId('plan'),
          date: date,
          time: time,
          topic: topic,
          isRest: isRest
        });
        showToast('Added to plan.');
      }
      resetPlanForm();
      persistAndRefreshStreaks();
      renderAll();
    });
    $('btn-plan-cancel').addEventListener('click', resetPlanForm);

    // Move plan modal
    $('btn-close-move').addEventListener('click', function () {
      $('modal-move-plan').classList.add('hidden');
    });
    $('form-move-plan').addEventListener('submit', function (e) {
      e.preventDefault();
      var id = $('move-plan-id').value;
      var newDate = $('move-plan-date').value;
      var item = data.plan.find(function (p) { return p.id === id; });
      if (item && newDate) {
        item.date = newDate;
        persistAndRefreshStreaks();
        renderAll();
        showToast('Moved to ' + newDate);
      }
      $('modal-move-plan').classList.add('hidden');
    });
    $('btn-move-plus1').addEventListener('click', function () {
      var id = $('move-plan-id').value;
      var item = data.plan.find(function (p) { return p.id === id; });
      if (item) {
        item.date = Streak.addDays(item.date, 1);
        persistAndRefreshStreaks();
        renderAll();
        showToast('Moved to ' + item.date);
      }
      $('modal-move-plan').classList.add('hidden');
    });

    // Syllabus: add subject
    $('form-add-subject').addEventListener('submit', function (e) {
      e.preventDefault();
      var name = $('input-new-subject').value.trim();
      if (!name) return;
      var newSubj = {
        id: Storage.makeId('subj'),
        name: name,
        topics: []
      };
      data.syllabus.push(newSubj);
      expandedSubjects.add(newSubj.id);
      $('input-new-subject').value = '';
      Storage.saveData(data);
      renderSyllabusScreen();
      showToast('Added subject: ' + name);
    });

    // Mistakes: add & filter
    $('form-mistake').addEventListener('submit', function (e) {
      e.preventDefault();
      var question = $('mistake-question').value.trim();
      var topic = $('mistake-topic').value.trim();
      var reason = $('mistake-reason').value.trim();
      if (!question || !topic || !reason) return;
      data.mistakes.unshift({
        id: Storage.makeId('mistake'),
        date: getTodayKey(),
        question: question,
        topic: topic,
        reason: reason,
        redone: false
      });
      $('mistake-question').value = '';
      $('mistake-topic').value = '';
      $('mistake-reason').value = '';
      Storage.saveData(data);
      renderMistakesScreen();
      showToast('Mistake saved.');
    });
    document.querySelectorAll('[data-mistake-filter]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        mistakeFilter = btn.dataset.mistakeFilter;
        renderMistakesScreen();
      });
    });

    // Progress: test score form
    $('test-date').value = getTodayKey();
    $('form-test').addEventListener('submit', function (e) {
      e.preventDefault();
      var title = $('test-title').value.trim();
      var date = $('test-date').value;
      var score = parseFloat($('test-score').value);
      var maxScore = parseFloat($('test-max').value);
      if (!title || !date || isNaN(score) || isNaN(maxScore) || maxScore <= 0) return;
      data.tests.unshift({
        id: Storage.makeId('test'),
        title: title,
        date: date,
        score: score,
        maxScore: maxScore
      });
      $('test-title').value = '';
      $('test-score').value = '';
      $('test-max').value = '';
      Storage.saveData(data);
      renderProgressScreen();
      showToast('Test score saved.');
    });

    // Settings & Exams modal
    $('btn-open-settings').addEventListener('click', openSettingsModal);
    $('btn-header-exam').addEventListener('click', openSettingsModal);
    $('btn-today-add-exam').addEventListener('click', openSettingsModal);
    $('btn-close-settings').addEventListener('click', function () {
      $('modal-settings').classList.add('hidden');
    });
    $('modal-settings').addEventListener('click', function (e) {
      if (e.target === $('modal-settings')) {
        $('modal-settings').classList.add('hidden');
      }
    });
    $('modal-move-plan').addEventListener('click', function (e) {
      if (e.target === $('modal-move-plan')) {
        $('modal-move-plan').classList.add('hidden');
      }
    });

    $('form-exam').addEventListener('submit', function (e) {
      e.preventDefault();
      var name = $('exam-name').value.trim();
      var date = $('exam-date').value;
      if (!name || !date) return;
      data.exams.push({ id: Storage.makeId('exam'), name: name, date: date });
      $('exam-name').value = '';
      $('exam-date').value = '';
      Storage.saveData(data);
      renderSettingsModal();
      renderAll();
      showToast('Exam countdown added.');
    });

    // Export / Import Backup
    $('btn-export-data').addEventListener('click', function () {
      var json = Storage.exportBackupJson(data);
      var blob = new Blob([json], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'ese-tracker-backup-' + getTodayKey() + '.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('Backup downloaded!');
    });

    $('input-import-data').addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var imported = Storage.parseBackupJson(String(reader.result || ''));
          if (!window.confirm('Replace current app data with this backup file?')) return;
          data = imported;
          Storage.saveData(data);
          startTimerTick();
          renderSettingsModal();
          renderAll();
          showToast('Backup restored!');
        } catch (err) {
          showToast('Invalid backup file.');
        } finally {
          $('input-import-data').value = '';
        }
      };
      reader.readAsText(file);
    });

    // Explicit delete all data
    $('btn-clear-all-data').addEventListener('click', function () {
      if (!window.confirm('Delete ALL saved study logs, timer sessions, mistakes, and custom edits?')) {
        return;
      }
      if (!window.confirm('Are you 100% sure? This cannot be undone unless you exported a backup.')) {
        return;
      }
      data = Storage.createDefaultData();
      Storage.saveData(data);
      startTimerTick();
      renderSettingsModal();
      renderAll();
      showToast('All data reset to default.');
    });
  }

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && (location.protocol === 'http:' || location.protocol === 'https:')) {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    }
  }

  // Boot
  bindEvents();
  startTimerTick();
  renderAll();
  registerServiceWorker();
})();
