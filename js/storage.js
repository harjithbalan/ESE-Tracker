/**
 * ESE Tracker - Data Storage, Preloaded GATE/ESE Plan & Backup Module
 */
(function (root) {
  'use strict';

  var STORAGE_KEY = 'ese_tracker_v1';

  function makeId(prefix) {
    return (
      (prefix || 'id') +
      '_' +
      Date.now().toString(36) +
      '_' +
      Math.random().toString(36).slice(2, 7)
    );
  }

  function createPreloadedPlan() {
    var items = [
      { date: '2027-01-01', topic: "Ohm's law, KCL, KVL", time: '9:00-10:30', isRest: false },
      { date: '2027-01-02', topic: 'Rest', time: '', isRest: true },
      { date: '2027-01-03', topic: 'Series, parallel, star-delta', time: '9:00-10:30', isRest: false },
      { date: '2027-01-04', topic: 'Source transformation', time: '6:00-7:00', isRest: false },
      { date: '2027-01-05', topic: 'Mesh', time: '6:00-7:00', isRest: false },
      { date: '2027-01-06', topic: 'Nodal', time: '6:00-7:00', isRest: false },
      { date: '2027-01-07', topic: 'Superposition', time: '6:00-7:00', isRest: false },
      { date: '2027-01-08', topic: 'Thevenin', time: '6:00-7:00', isRest: false },
      { date: '2027-01-09', topic: 'Rest', time: '', isRest: true },
      { date: '2027-01-10', topic: 'Redo mistakes', time: '6:00-7:00', isRest: false },
      { date: '2027-01-11', topic: 'Norton', time: '6:00-7:00', isRest: false },
      { date: '2027-01-12', topic: 'Max power transfer', time: '6:00-7:00', isRest: false },
      { date: '2027-01-13', topic: 'Mixed GATE questions', time: '6:00-7:00', isRest: false },
      { date: '2027-01-14', topic: 'Self test', time: '6:00-7:00', isRest: false }
    ];

    return items.map(function (item, index) {
      return {
        id: 'plan_init_' + (index + 1),
        date: item.date,
        topic: item.topic,
        time: item.time,
        isRest: item.isRest
      };
    });
  }

  function createPreloadedSyllabus() {
    var defs = [
      {
        name: 'Maths',
        topics: ['Linear Algebra', 'Calculus', 'Differential Equations', 'Complex Variables', 'Probability & Statistics', 'Numerical Methods']
      },
      {
        name: 'Circuits',
        topics: ["Ohm's Law, KCL & KVL", 'Mesh & Nodal Analysis', 'Network Theorems (Thevenin, Norton, MPT)', 'Transient Analysis (RL, RC, RLC)', 'Sinusoidal Steady State & Resonance', 'Two-Port Networks & Three-Phase Circuits']
      },
      {
        name: 'Electromagnetics',
        topics: ['Vector Calculus', 'Electrostatics', 'Magnetostatics', "Maxwell's Equations", 'Transmission Lines']
      },
      {
        name: 'Signals',
        topics: ['Continuous & Discrete Signals', 'LTI Systems & Convolution', 'Fourier Series & Transform', 'Laplace Transform', 'Z-Transform & Sampling']
      },
      {
        name: 'Machines',
        topics: ['Single & Three-Phase Transformers', 'DC Machines', 'Three-Phase Induction Motors', 'Synchronous Machines', 'Special Machines']
      },
      {
        name: 'Power Systems',
        topics: ['Transmission Line Parameters & Performance', 'Per-Unit & Load Flow Studies', 'Symmetrical & Unsymmetrical Faults', 'Power System Stability', 'Switchgear & Protection']
      },
      {
        name: 'Control',
        topics: ['Block Diagrams & Signal Flow Graphs', 'Time Response & Routh-Hurwitz', 'Root Locus', 'Frequency Response (Bode & Nyquist)', 'State Space & Compensators']
      },
      {
        name: 'Measurements',
        topics: ['Error Analysis & Standards', 'Analog Meters (PMMC, MI, Dynamometer)', 'AC & DC Bridges', 'Power & Energy Measurement', 'CRO, Digital Meters & Transducers']
      },
      {
        name: 'Analog and Digital Electronics',
        topics: ['Diode & BJT/MOSFET Amplifiers', 'Op-Amps & Oscillators', 'Boolean Algebra & Combinational Logic', 'Sequential Circuits (Flip-Flops, Counters)', 'ADC, DAC & Microprocessors']
      },
      {
        name: 'Power Electronics',
        topics: ['Power Semiconductor Switches (SCR, MOSFET, IGBT)', 'Controlled & Uncontrolled Rectifiers', 'DC-DC Choppers', 'Inverters & PWM', 'AC Voltage Controllers']
      },
      {
        name: 'General Studies',
        topics: ['Current Affairs (National & International)', 'Engineering Ethics & Values', 'Project Management', 'Energy, Environment & Standards', 'Quality, Safety & ICT']
      },
      {
        name: 'Aptitude',
        topics: ['Quantitative Aptitude', 'Data Interpretation', 'Analytical & Spatial Reasoning', 'Verbal Ability']
      }
    ];

    return defs.map(function (subj, sIdx) {
      return {
        id: 'subj_' + (sIdx + 1),
        name: subj.name,
        topics: subj.topics.map(function (title, tIdx) {
          return {
            id: 'topic_' + (sIdx + 1) + '_' + (tIdx + 1),
            title: title,
            status: 'not_started'
          };
        })
      };
    });
  }

  function createDefaultData() {
    return {
      version: 1,
      settings: {
        restDays: [6] // Saturday by default (0 = Sun .. 6 = Sat)
      },
      longestStreak: 0,
      logs: {},
      timerState: {
        running: false,
        startedAtMs: null,
        elapsedMs: 0,
        topic: ''
      },
      timerSessions: [],
      plan: createPreloadedPlan(),
      syllabus: createPreloadedSyllabus(),
      mistakes: [],
      exams: [
        { id: 'exam_gate_2029', name: 'GATE EE 2029 (Est.)', date: '2029-02-03' },
        { id: 'exam_ese_2029', name: 'UPSC ESE Prelims 2029 (Est.)', date: '2029-02-18' }
      ],
      tests: []
    };
  }

  function normalizeData(raw) {
    var defaults = createDefaultData();
    if (!raw || typeof raw !== 'object') {
      return defaults;
    }

    var data = {
      version: 1,
      settings: {
        restDays:
          raw.settings && Array.isArray(raw.settings.restDays)
            ? raw.settings.restDays.filter(function (d) {
                return Number.isInteger(d) && d >= 0 && d <= 6;
              })
            : defaults.settings.restDays
      },
      longestStreak:
        typeof raw.longestStreak === 'number' && raw.longestStreak >= 0
          ? Math.floor(raw.longestStreak)
          : 0,
      logs: raw.logs && typeof raw.logs === 'object' && !Array.isArray(raw.logs) ? raw.logs : {},
      timerState:
        raw.timerState && typeof raw.timerState === 'object'
          ? {
              running: !!raw.timerState.running,
              startedAtMs:
                typeof raw.timerState.startedAtMs === 'number' ? raw.timerState.startedAtMs : null,
              elapsedMs:
                typeof raw.timerState.elapsedMs === 'number' && raw.timerState.elapsedMs >= 0
                  ? raw.timerState.elapsedMs
                  : 0,
              topic: typeof raw.timerState.topic === 'string' ? raw.timerState.topic : ''
            }
          : defaults.timerState,
      timerSessions: Array.isArray(raw.timerSessions) ? raw.timerSessions : [],
      plan: Array.isArray(raw.plan) ? raw.plan : defaults.plan,
      syllabus: Array.isArray(raw.syllabus) ? raw.syllabus : defaults.syllabus,
      mistakes: Array.isArray(raw.mistakes) ? raw.mistakes : [],
      exams: Array.isArray(raw.exams) ? raw.exams : defaults.exams,
      tests: Array.isArray(raw.tests) ? raw.tests : []
    };

    // Normalize each log entry to always preserve seconds, questions, done
    Object.keys(data.logs).forEach(function (dateKey) {
      var entry = data.logs[dateKey] || {};
      var seconds =
        typeof entry.seconds === 'number' && entry.seconds >= 0
          ? Math.floor(entry.seconds)
          : typeof entry.minutes === 'number' && entry.minutes >= 0
            ? Math.floor(entry.minutes) * 60
            : 0;
      data.logs[dateKey] = {
        seconds: seconds,
        questions:
          typeof entry.questions === 'number' && entry.questions >= 0
            ? Math.floor(entry.questions)
            : 0,
        done: !!entry.done
      };
    });

    return data;
  }

  function loadData() {
    try {
      var rawText = root.localStorage.getItem(STORAGE_KEY);
      if (!rawText) {
        var initial = createDefaultData();
        saveData(initial);
        return initial;
      }
      var parsed = JSON.parse(rawText);
      return normalizeData(parsed);
    } catch (err) {
      return createDefaultData();
    }
  }

  function saveData(data) {
    try {
      root.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
      return true;
    } catch (err) {
      return false;
    }
  }

  function exportBackupJson(data) {
    return JSON.stringify(
      {
        app: 'ESE Tracker',
        exportedAt: new Date().toISOString(),
        data: data
      },
      null,
      2
    );
  }

  function parseBackupJson(jsonText) {
    var parsed = JSON.parse(jsonText);
    var payload = parsed && parsed.data && typeof parsed.data === 'object' ? parsed.data : parsed;
    if (!payload || typeof payload !== 'object' || (!payload.plan && !payload.logs && !payload.syllabus)) {
      throw new Error('This file does not look like an ESE Tracker backup.');
    }
    return normalizeData(payload);
  }

  var api = {
    STORAGE_KEY: STORAGE_KEY,
    makeId: makeId,
    createPreloadedPlan: createPreloadedPlan,
    createPreloadedSyllabus: createPreloadedSyllabus,
    createDefaultData: createDefaultData,
    normalizeData: normalizeData,
    loadData: loadData,
    saveData: saveData,
    exportBackupJson: exportBackupJson,
    parseBackupJson: parseBackupJson
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  root.ESEStorage = api;
})(typeof window !== 'undefined' ? window : globalThis);
