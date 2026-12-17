(function () {
  'use strict';

  var DATA_URL = 'hours.json';

  var totalHoursEl = document.getElementById('totalHours');
  var totalEntriesEl = document.getElementById('totalEntries');
  var tableArea = document.getElementById('tableArea');

  document.addEventListener('DOMContentLoaded', init);

  /* ---------- Loading ---------- */

  function init() {
    fetch(DATA_URL, { cache: 'no-store' })
      .then(function (response) {
        if (!response.ok) {
          throw new Error('HTTP ' + response.status);
        }
        return response.json();
      })
      .then(function (data) {
        render(normalizeEntries(data));
      })
      .catch(function (error) {
        renderError(error);
      });
  }

  function normalizeEntries(data) {
    if (!Array.isArray(data)) {
      throw new Error('hours.json does not contain a list of entries.');
    }

    return data
      .filter(function (item) {
        return item && typeof item === 'object' &&
          isValidDate(item.date) &&
          parseTime(item.startTime) !== null &&
          parseTime(item.endTime) !== null;
      })
      .map(function (item) {
        var start = parseTime(item.startTime);
        var end = parseTime(item.endTime);

        return {
          id: String(item.id || ''),
          date: item.date,
          startTime: formatTime(start),
          endTime: formatTime(end),
          description: typeof item.description === 'string' ? item.description : '',
          hours: calculateHours(start, end)
        };
      })
      .sort(function (a, b) {
        if (a.date !== b.date) return a.date < b.date ? 1 : -1;
        if (a.startTime !== b.startTime) return a.startTime < b.startTime ? 1 : -1;
        return 0;
      });
  }

  /* ---------- Rendering ---------- */

  function render(entries) {
    var total = entries.reduce(function (sum, entry) {
      return sum + entry.hours;
    }, 0);

    totalHoursEl.innerHTML = formatNumber(total) + '<small>h</small>';
    totalEntriesEl.textContent = String(entries.length);

    if (entries.length === 0) {
      tableArea.innerHTML = '<p class="state">No work entries have been recorded yet.</p>';
      return;
    }

    var rows = entries.map(function (entry) {
      var description = entry.description
        ? escapeHtml(entry.description)
        : '<span class="muted">&mdash;</span>';

      return '' +
        '<tr>' +
          '<td data-label="Date">' + escapeHtml(formatDate(entry.date)) + '</td>' +
          '<td data-label="Start">' + escapeHtml(entry.startTime) + '</td>' +
          '<td data-label="End">' + escapeHtml(entry.endTime) + '</td>' +
          '<td data-label="Description" class="desc">' + description + '</td>' +
          '<td data-label="Hours" class="num">' + formatNumber(entry.hours) + ' h</td>' +
        '</tr>';
    }).join('');

    tableArea.innerHTML =
      '<div class="table-wrap">' +
        '<table class="data-table">' +
          '<thead>' +
            '<tr>' +
              '<th>Date</th>' +
              '<th>Start</th>' +
              '<th>End</th>' +
              '<th>Description</th>' +
              '<th class="num">Hours</th>' +
            '</tr>' +
          '</thead>' +
          '<tbody>' + rows + '</tbody>' +
        '</table>' +
      '</div>';
  }

  function renderError(error) {
    totalHoursEl.textContent = '—';
    totalEntriesEl.textContent = '—';

    tableArea.innerHTML =
      '<p class="state state-error">' +
        '<strong>Could not load work entries.</strong>' +
        'Make sure <code>hours.json</code> exists next to <code>index.html</code> ' +
        'and contains valid JSON. (' + escapeHtml(error.message) + ')' +
      '</p>';
  }

  /* ---------- Helpers ---------- */

  function parseTime(value) {
    if (typeof value !== 'string') return null;

    var match = value.trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
    if (!match) return null;

    var hours = Number(match[1]);
    var minutes = Number(match[2]);

    if (hours > 23 || minutes > 59) return null;

    return hours * 60 + minutes;
  }

  function formatTime(totalMinutes) {
    var hours = Math.floor(totalMinutes / 60);
    var minutes = totalMinutes % 60;
    return String(hours).padStart(2, '0') + ':' + String(minutes).padStart(2, '0');
  }

  // Handles shifts that cross midnight.
  function calculateHours(start, end) {
    var diff = end - start;
    if (diff < 0) diff += 24 * 60;
    return Math.round((diff / 60) * 100) / 100;
  }

  function isValidDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return false;
    }

    var parts = value.split('-');
    var year = Number(parts[0]);
    var month = Number(parts[1]);
    var day = Number(parts[2]);
    var date = new Date(year, month - 1, day);

    return date.getFullYear() === year &&
      date.getMonth() === month - 1 &&
      date.getDate() === day;
  }

  function formatDate(value) {
    var parts = String(value).split('-');
    if (parts.length !== 3) return value;

    var date = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    if (isNaN(date.getTime())) return value;

    return date.toLocaleDateString(undefined, {
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    });
  }

  function formatNumber(value) {
    var number = Number(value);
    if (!isFinite(number)) return '0';
    return String(Math.round(number * 100) / 100);
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }
})();