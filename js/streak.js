/**
 * ESE Tracker - Streak & Local Date Engine
 * Pure functions with zero DOM/localStorage dependencies so rules can be tested cleanly.
 */
(function (root) {
  'use strict';

  /**
   * Formats a Date object as local YYYY-MM-DD (never UTC).
   * @param {Date} [date]
   * @returns {string}
   */
  function toLocalDateKey(date) {
    var d = date instanceof Date ? date : new Date();
    var year = d.getFullYear();
    var month = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return year + '-' + month + '-' + day;
  }

  /**
   * Parses a YYYY-MM-DD key into a local Date at 12:00 PM (avoids DST midnight shifts).
   * @param {string} key
   * @returns {Date}
   */
  function parseLocalDateKey(key) {
    var parts = String(key).split('-');
    var year = parseInt(parts[0], 10);
    var month = parseInt(parts[1], 10) - 1;
    var day = parseInt(parts[2], 10);
    return new Date(year, month, day, 12, 0, 0, 0);
  }

  /**
   * Adds delta calendar days to a YYYY-MM-DD key in local time.
   * @param {string} key
   * @param {number} delta
   * @returns {string}
   */
  function addDays(key, delta) {
    var d = parseLocalDateKey(key);
    d.setDate(d.getDate() + delta);
    return toLocalDateKey(d);
  }

  /**
   * Returns local weekday index (0 = Sunday .. 6 = Saturday) for a YYYY-MM-DD key.
   * @param {string} key
   * @returns {number}
   */
  function getWeekday(key) {
    return parseLocalDateKey(key).getDay();
  }

  /**
   * Returns difference in whole calendar days (b - a).
   * @param {string} keyA
   * @param {string} keyB
   * @returns {number}
   */
  function diffDays(keyA, keyB) {
    var a = parseLocalDateKey(keyA);
    var b = parseLocalDateKey(keyB);
    return Math.round((b.getTime() - a.getTime()) / 86400000);
  }

  /**
   * Returns total whole minutes studied from a day log entry.
   * Supports both { seconds } and { minutes } shapes.
   * @param {object} log
   * @returns {number}
   */
  function getLogMinutes(log) {
    if (!log) return 0;
    if (typeof log.seconds === 'number' && !isNaN(log.seconds)) {
      return Math.floor(Math.max(0, log.seconds) / 60);
    }
    if (typeof log.minutes === 'number' && !isNaN(log.minutes)) {
      return Math.floor(Math.max(0, log.minutes));
    }
    return 0;
  }

  /**
   * Returns exact study seconds from a day log entry.
   * @param {object} log
   * @returns {number}
   */
  function getLogSeconds(log) {
    if (!log) return 0;
    if (typeof log.seconds === 'number' && !isNaN(log.seconds)) {
      return Math.max(0, Math.floor(log.seconds));
    }
    if (typeof log.minutes === 'number' && !isNaN(log.minutes)) {
      return Math.max(0, Math.floor(log.minutes) * 60);
    }
    return 0;
  }

  /**
   * A day qualifies if the student studied 20+ minutes OR solved 3+ questions.
   * @param {object} log
   * @returns {boolean}
   */
  function isDayQualified(log) {
    if (!log) return false;
    var mins = getLogMinutes(log);
    var qs = typeof log.questions === 'number' ? log.questions : 0;
    return mins >= 20 || qs >= 3;
  }

  /**
   * Checks whether a given YYYY-MM-DD key is a rest day.
   * A day is a rest day if its weekday is in settings.restDays (default [6] = Saturday)
   * OR if a plan item on that date has isRest === true (and no non-rest topic on that date).
   * @param {string} dateKey
   * @param {object} [settings]
   * @param {Array} [plan]
   * @returns {boolean}
   */
  function isRestDay(dateKey, settings, plan) {
    var restWeekdays =
      settings && Array.isArray(settings.restDays) ? settings.restDays : [6];
    if (Array.isArray(plan)) {
      var dayItems = plan.filter(function (item) {
        return item && item.date === dateKey;
      });
      if (dayItems.length > 0) {
        var hasStudyTopic = dayItems.some(function (item) {
          return !item.isRest;
        });
        var hasRestMarker = dayItems.some(function (item) {
          return !!item.isRest;
        });
        if (hasRestMarker && !hasStudyTopic) {
          return true;
        }
      }
    }
    var weekday = getWeekday(dateKey);
    return restWeekdays.indexOf(weekday) !== -1;
  }

  /**
   * Only today and yesterday (local time) can be logged.
   * @param {string} targetDateKey
   * @param {string} [todayKey]
   * @returns {boolean}
   */
  function canLogDate(targetDateKey, todayKey) {
    var today = todayKey || toLocalDateKey(new Date());
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(targetDateKey))) {
      return false;
    }
    var yesterday = addDays(today, -1);
    return targetDateKey === today || targetDateKey === yesterday;
  }

  /**
   * Calculates currentStreak and longestStreak from daily logs using all streak rules:
   * - 20+ minutes OR 3+ questions qualifies a non-rest day
   * - Rest days neither add to nor break the streak
   * - Missing any other past day resets current streak
   * - Today does not count as missed until it is over
   * - Longest streak is never lost
   *
   * @param {object} params
   * @param {object} params.logs Map of YYYY-MM-DD -> log
   * @param {object} [params.settings] { restDays: number[] }
   * @param {Array} [params.plan] Plan items for per-date rest markers
   * @param {number} [params.storedLongestStreak] Previously saved longest streak
   * @param {string} [params.todayKey] Override local today key (for tests)
   * @returns {{ currentStreak: number, longestStreak: number, todayQualified: boolean, todayIsRest: boolean }}
   */
  function calculateStreaks(params) {
    var opts = params || {};
    var logs = opts.logs || {};
    var settings = opts.settings || { restDays: [6] };
    var plan = opts.plan || [];
    var storedLongest =
      typeof opts.storedLongestStreak === 'number'
        ? Math.max(0, opts.storedLongestStreak)
        : 0;
    var todayKey = opts.todayKey || toLocalDateKey(new Date());

    var todayIsRest = isRestDay(todayKey, settings, plan);
    var todayQualified = isDayQualified(logs[todayKey]);

    // Find all date keys <= todayKey that are qualified non-rest days
    var qualifiedKeys = Object.keys(logs)
      .filter(function (key) {
        return (
          /^\d{4}-\d{2}-\d{2}$/.test(key) &&
          key <= todayKey &&
          !isRestDay(key, settings, plan) &&
          isDayQualified(logs[key])
        );
      })
      .sort();

    if (qualifiedKeys.length === 0) {
      return {
        currentStreak: 0,
        longestStreak: storedLongest,
        todayQualified: todayQualified,
        todayIsRest: todayIsRest
      };
    }

    var startKey = qualifiedKeys[0];
    var running = 0;
    var maxRun = 0;
    var cursor = startKey;

    while (cursor <= todayKey) {
      if (isRestDay(cursor, settings, plan)) {
        // Rest days neither add to nor break the streak
      } else if (isDayQualified(logs[cursor])) {
        running += 1;
        if (running > maxRun) {
          maxRun = running;
        }
      } else if (cursor !== todayKey) {
        // Past non-rest day failed threshold -> resets streak
        running = 0;
      }
      // If cursor === todayKey and not qualified yet, today is not over so running is preserved
      cursor = addDays(cursor, 1);
    }

    return {
      currentStreak: running,
      longestStreak: Math.max(storedLongest, maxRun, running),
      todayQualified: todayQualified,
      todayIsRest: todayIsRest
    };
  }

  var api = {
    toLocalDateKey: toLocalDateKey,
    parseLocalDateKey: parseLocalDateKey,
    addDays: addDays,
    getWeekday: getWeekday,
    diffDays: diffDays,
    getLogMinutes: getLogMinutes,
    getLogSeconds: getLogSeconds,
    isDayQualified: isDayQualified,
    isRestDay: isRestDay,
    canLogDate: canLogDate,
    calculateStreaks: calculateStreaks
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.ESEStreak = api;
})(typeof window !== 'undefined' ? window : globalThis);
