// ==UserScript==
// @name         tzcpa_auto_worktime
// @namespace    tzcpa.worktime
// @version      1.4.0
// @author       completely by GPT 6.1 Terra Max
// @license      MIT
// @description  auto_fill worktime for tzcpa.com, support project and weekday plan, remember city and project external type, auto fill and submit.
// @match        https://time.tzcpa.com/*
// @homepageURL  https://github.com/maxwell0521/tzcpa_auto_worktime
// @noframes
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  function mountAssistant() {
    let disposed = false;

    function assertMounted() {
      if (disposed) throw new Error('已离开工时填报页面。');
    }

    const STORAGE_PREFIX = 'tzcpa-worktime-helper.';
    const WEEKDAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
    const HOURS = '8';

    const host = document.createElement('div');
    host.id = 'tzcpa-worktime-helper';
    const shadow = host.attachShadow({ mode: 'open' });
    shadow.innerHTML = `
    <style>
      :host { all: initial; }
      * { box-sizing: border-box; }
      .container {
        position: fixed; right: 50px; bottom: 50px; z-index: 2147483647;
        color: #202631; font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Microsoft YaHei", sans-serif;
      }
      .panel {
        width: min(360px, calc(100vw - 40px)); max-height: calc(100vh - 100px);
        overflow: auto; margin-bottom: 10px; padding: 16px;
        background: #fff; border: 1px solid #dce2eb; border-radius: 12px;
        box-shadow: 0 8px 30px rgba(20, 35, 60, .2);
      }
      [hidden] { display: none !important; }
      h2 { margin: 0 0 12px; font-size: 16px; }
      label { display: block; margin: 10px 0 4px; font-weight: 600; }
      .field-row { display: flex; align-items: center; gap: 7px; }
      .field-row input {
        display: block; flex: 1; min-width: 0; height: 34px; padding: 5px 8px;
        border: 1px solid #c8d1df; border-radius: 5px; background: white;
        color: #202631; font: inherit;
      }
      .field-row input:focus { border-color: #376de3; outline: 2px solid #d6e3ff; }
      .help {
        position: relative; flex: 0 0 20px; width: 20px; height: 20px; padding: 0;
        border: 1px solid #9aa8bb; border-radius: 50%; background: #fff;
        color: #52647a; font-size: 12px; line-height: 18px; text-align: center;
      }
      .tooltip {
        display: none; position: absolute; top: calc(100% + 6px); right: 0;
        width: 250px; padding: 8px 10px; border-radius: 6px; background: #293345;
        color: white; font-size: 12px; line-height: 1.5; text-align: left;
        white-space: normal; z-index: 1; box-shadow: 0 4px 12px rgba(20, 35, 60, .2);
      }
      .help:hover .tooltip, .help:focus-visible .tooltip { display: block; }
      .projects {
        max-height: 160px; overflow: auto; margin: 6px 0 10px; padding: 8px;
        background: #f5f7fb; border-radius: 5px; font-size: 12px; overflow-wrap: anywhere;
      }
      .project-row { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; padding: 3px 0; }
      .project-title { flex: 1 1 155px; min-width: 0; overflow-wrap: anywhere; }
      .project-options { display: flex; flex: 0 0 auto; align-items: center; gap: 8px; white-space: nowrap; }
      .project-options label { display: inline-flex; align-items: center; gap: 3px; margin: 0; font-weight: normal; }
      .project-options input { width: 13px; height: 13px; margin: 0; accent-color: #315fd4; }
      .actions { display: flex; gap: 6px; margin-top: 14px; }
      button {
        border: 0; border-radius: 6px; cursor: pointer; font: inherit;
      }
      .actions button { flex: 1; padding: 7px 4px; background: #eaf0ff; color: #2453b9; }
      .actions .primary, .toggle { background: #315fd4; color: white; }
      button:disabled { cursor: wait; opacity: .55; }
      .status { min-height: 20px; margin-top: 9px; color: #49566a; white-space: pre-wrap; overflow-wrap: anywhere; }
      .status.error { color: #b42318; }
      .toggle { display: block; margin-left: auto; padding: 9px 16px; box-shadow: 0 4px 16px rgba(20, 35, 60, .25); }
    </style>
    <div class="container">
      <section class="panel" hidden aria-label="工时填报助手">
        <h2>工时填报助手</h2>
        <label for="base-city">Base 城市</label>
        <div class="field-row">
          <input id="base-city" type="text" placeholder="例如：深圳" autocomplete="off">
          <button type="button" class="help" aria-label="Base 城市说明" aria-describedby="city-tip">?
            <span class="tooltip" id="city-tip" role="tooltip">首次使用默认深圳。项目名称包含 Base 城市时为市内，否则为市外；项目的手动选择会记住。修改 Base 城市后所有项目按新城市重新判断。提交成功后记住城市。</span>
          </button>
        </div>

        <label for="project-plan">项目与星期</label>
        <div class="field-row">
          <input id="project-plan" type="text" placeholder="例如：01-135 02-24 00-1" autocomplete="off">
          <button type="button" class="help" aria-label="项目与星期说明" aria-describedby="plan-tip">?
            <span class="tooltip" id="plan-tip" role="tooltip">项目按页面顺序编号，1～7 对应周一至周日。01-135 表示第一个项目的周一、三、五；00-1 表示周一请假。多个安排用空格分隔，输入后点击“填写”。只修改指定星期；首次单项目的其他可填日按城市选择外勤，工时数使用系统默认值。</span>
          </button>
        </div>
        <div class="projects" aria-label="当前项目顺序"></div>

        <div class="actions">
          <button type="button" data-action="fill">填写</button>
          <button type="button" data-action="submit">提交</button>
          <button type="button" class="primary" data-action="fill-submit">一键填写提交</button>
        </div>
        <div class="status" role="status" aria-live="polite"></div>
      </section>
      <button type="button" class="toggle" aria-expanded="false">工时助手</button>
    </div>`;
    document.body.appendChild(host);

    const panel = shadow.querySelector('.panel');
    const toggle = shadow.querySelector('.toggle');
    const cityInput = shadow.querySelector('#base-city');
    const planInput = shadow.querySelector('#project-plan');
    const projectList = shadow.querySelector('.projects');
    const status = shadow.querySelector('.status');
    const actionButtons = Array.from(shadow.querySelectorAll('.actions button'));
    const submissionKey = STORAGE_PREFIX + 'last-submission';
    const storedSubmission = localStorage.getItem(submissionKey);
    let savedSubmission = storedSubmission ? JSON.parse(storedSubmission) : null;
    let savedCity = savedSubmission ? savedSubmission.city : localStorage.getItem(STORAGE_PREFIX + 'city') || '深圳';
    const projectChoicesKey = STORAGE_PREFIX + 'project-external-types';
    const storedProjectChoices = localStorage.getItem(projectChoicesKey);
    const projectChoiceState = storedProjectChoices
      ? JSON.parse(storedProjectChoices)
      : { city: savedCity, choices: [] };
    let projectChoiceCity = projectChoiceState.city;
    let projectChoices = new Map(projectChoiceState.choices);
    localStorage.removeItem(STORAGE_PREFIX + 'plan');
    const applied = new Map();
    const messageHooks = new Map();
    const pendingSubmissions = new WeakMap();
    let activeSchedule = null;
    let autoObserver;
    let running = false;

    function showStatus(message, isError = false) {
      status.textContent = message;
      status.classList.toggle('error', isError);
    }

    cityInput.value = savedCity;

    function getWeekCard() {
      assertMounted();
      const card = document.querySelector('.workHour .weekCard');
      if (!card || card.getClientRects().length === 0) {
        throw new Error('请先切换到工时填报的周视图。');
      }
      return card;
    }

    function getProjectRows(card) {
      return Array.from(card.querySelectorAll('.weekBody .role-section > ul.infinite-list > li'));
    }

    function getProjectEntries(card) {
      const rows = getProjectRows(card);
      if (!rows.length) return [];
      const component = card.parentElement.__vue__;
      if (!component || !Array.isArray(component.partnerProjects) ||
          !Array.isArray(component.reviewerProjects) || !Array.isArray(component.otherProjects)) {
        throw new Error('无法读取页面的项目列表。');
      }
      const projects = [...component.partnerProjects, ...component.reviewerProjects, ...component.otherProjects];
      if (projects.length !== rows.length) throw new Error('项目列表与页面显示不一致。');
      return rows.map((row, index) => ({ row, project: projects[index], index: index + 1 }));
    }

    function projectName(row) {
      const name = row.querySelector('.itemDiv .projectName');
      return name ? name.textContent.trim() : '';
    }

    function projectCode(project) {
      if (project.matterCode === null || project.matterCode === undefined || project.matterCode === '') {
        throw new Error('页面项目缺少项目编号，无法记忆市内市外。');
      }
      return String(project.matterCode);
    }

    function syncProjectCity(city) {
      if (projectChoiceCity === city) return false;
      localStorage.setItem(projectChoicesKey, JSON.stringify({ city, choices: [] }));
      projectChoiceCity = city;
      projectChoices = new Map();
      return true;
    }

    function saveProjectChoice(project, value) {
      const choices = new Map(projectChoices);
      choices.set(projectCode(project), value);
      localStorage.setItem(projectChoicesKey, JSON.stringify({ city: projectChoiceCity, choices: [...choices] }));
      projectChoices = choices;
    }

    function projectExternalType(entry, city) {
      const name = projectName(entry.row);
      if (entry.project.matterType !== 0 || !name) return -1;
      const code = projectCode(entry.project);
      if (projectChoices.has(code)) return projectChoices.get(code);
      return name.includes(city) ? 0 : 1;
    }

    let projectControls = [];

    function refreshProjectControls() {
      const city = cityInput.value.trim() || '深圳';
      for (const control of projectControls) {
        const selected = projectExternalType(control.entry, city);
        control.inside.checked = selected === 0;
        control.outside.checked = selected === 1;
      }
    }

    function showProjects() {
      projectList.replaceChildren();
      projectControls = [];
      try {
        const entries = getProjectEntries(getWeekCard());
        if (!entries.length) {
          projectList.textContent = '当前周没有项目或事项。';
          return;
        }
        const city = cityInput.value.trim() || '深圳';
        syncProjectCity(city);
        entries.forEach(entry => {
          const name = projectName(entry.row);
          const characters = Array.from(name || '无项目名称');
          const line = document.createElement('div');
          line.className = 'project-row';
          const title = document.createElement('span');
          title.className = 'project-title';
          title.title = name || '无项目名称';
          title.textContent = String(entry.index).padStart(2, '0') + '  ' +
            (characters.length > 20 ? characters.slice(0, 20).join('') + '…' : characters.join(''));
          title.setAttribute('aria-label', String(entry.index).padStart(2, '0') + ' ' + (name || '无项目名称'));
          line.appendChild(title);

          const selected = projectExternalType(entry, city);
          const options = document.createElement('div');
          options.className = 'project-options';
          if (selected === -1) {
            options.textContent = '无';
          } else {
            const inputs = [];
            for (const [label, value] of [['市内', 0], ['市外', 1]]) {
              const option = document.createElement('label');
              const input = document.createElement('input');
              input.type = 'radio';
              input.name = 'project-' + entry.index;
              input.value = String(value);
              input.checked = selected === value;
              input.disabled = running;
              input.addEventListener('change', () => {
                if (!input.checked) return;
                try {
                  const code = projectCode(entry.project);
                  const current = getProjectEntries(getWeekCard()).find(candidate =>
                    candidate.project.matterType === 0 && String(candidate.project.matterCode) === code
                  );
                  if (!current) {
                    showProjects();
                    throw new Error('项目列表已变化，请重新选择。');
                  }
                  const cityChanged = syncProjectCity(cityInput.value.trim() || '深圳');
                  saveProjectChoice(current.project, value);
                  if (current.index !== entry.index || current.row !== entry.row) showProjects();
                  else refreshProjectControls();
                  updateProjectSelections(cityChanged ? null : current.index);
                } catch (error) {
                  refreshProjectControls();
                  showStatus('保存项目外勤类型失败：' + error.message, true);
                }
              });
              option.appendChild(input);
              const text = document.createElement('span');
              text.textContent = label;
              option.appendChild(text);
              options.appendChild(option);
              inputs.push(input);
            }
            projectControls.push({ entry, inside: inputs[0], outside: inputs[1] });
          }
          line.appendChild(options);
          projectList.appendChild(line);
        });
      } catch (error) {
        projectList.textContent = error.message;
      }
    }

    toggle.addEventListener('click', () => {
      panel.hidden = !panel.hidden;
      toggle.setAttribute('aria-expanded', String(!panel.hidden));
      if (!panel.hidden) showProjects();
    });

    function parsePlan(value) {
      const text = value.trim();
      if (!/^\d{2}-[1-7]+(?:\s+\d{2}-[1-7]+)*$/.test(text)) {
        throw new Error('项目与星期格式不正确，请按 01-135 02-24 00-1 填写。');
      }
      const plan = new Map();
      const leave = new Set();
      for (const part of text.split(/\s+/)) {
        const [number, days] = part.trim().split('-');
        const index = Number(number);
        if (index === 0) {
          for (const day of days) leave.add(Number(day));
          continue;
        }
        if (!plan.has(index)) plan.set(index, new Set());
        for (const day of days) plan.get(index).add(Number(day));
      }
      return { plan, leave };
    }

    function cloneSchedule(schedule) {
      return schedule.map(day => day && (day.type === 'leave'
        ? { type: 'leave' }
        : { type: 'work', projects: [...day.projects] }));
    }

    function buildSchedule(rows, text) {
      const { plan, leave } = text ? parsePlan(text) : { plan: new Map(), leave: new Set() };
      const invalidNumbers = Array.from(plan.keys()).filter(index => index > rows.length);
      if (invalidNumbers.length) {
        throw new Error('当前页面没有以下项目编号：' + invalidNumbers.map(index => String(index).padStart(2, '0')).join('、'));
      }

      const previous = activeSchedule || (savedSubmission && savedSubmission.schedule);
      let schedule;
      if (previous) {
        schedule = cloneSchedule(previous);
      } else if (rows.length === 1) {
        schedule = Array.from({ length: 7 }, () => ({ type: 'work', projects: [1] }));
      } else if (plan.size) {
        schedule = Array(7).fill(null);
      } else {
        throw new Error('当前页面有多个项目，请填写项目与星期，例如：01-135 02-24。');
      }

      const changes = new Map();
      for (const [index, days] of plan) {
        for (const day of days) {
          if (!changes.has(day)) changes.set(day, []);
          changes.get(day).push(index);
        }
      }
      for (const day of leave) changes.set(day, null);
      for (const [day, projects] of changes) {
        schedule[day - 1] = projects === null ? { type: 'leave' } : { type: 'work', projects };
      }

      const allDays = new Set([1, 2, 3, 4, 5, 6, 7]);
      return {
        schedule,
        affectedDays: activeSchedule && text ? new Set(changes.keys()) : allDays,
        explicitDays: new Set(changes.keys()),
      };
    }

    function waitFor(read, description) {
      return new Promise((resolve, reject) => {
        const deadline = Date.now() + 2000;
        function check() {
          if (disposed) return reject(new Error('已离开工时填报页面。'));
          const value = read();
          if (value) return resolve(value);
          if (Date.now() >= deadline) return reject(new Error(description));
          setTimeout(check, 25);
        }
        check();
      });
    }

    function getFormModel(form) {
      const formComponent = form.__vue__;
      if (!formComponent || !formComponent.model || typeof formComponent.model.matterType !== 'number') {
        throw new Error('无法读取页面的工时表单。');
      }
      return formComponent.model;
    }

    async function selectExternalType(form, model, label, value) {
      assertMounted();
      const select = form.querySelector('.fillInput .el-select');
      const selectInput = select && select.querySelector('input.el-input__inner');
      const component = select && select.__vue__;
      if (!selectInput || !component || !component.$refs.popper) {
        throw new Error('找不到页面的外勤类型选择框。');
      }
      const isSelected = () => value === -1
        ? model.externalWorkType === -1 || model.externalWorkType == null
        : model.externalWorkType === value;
      if (isSelected()) return;
      if (selectInput.disabled) throw new Error('页面的外勤类型选择框不可用。');

      const dropdown = component.$refs.popper.$el;
      const option = Array.from(dropdown.querySelectorAll('.el-select-dropdown__item'))
        .find(item => item.textContent.trim() === label);
      if (!option || option.classList.contains('is-disabled')) {
        throw new Error('找不到可选的外勤类型：' + label + '。');
      }
      if (!component.visible) select.click();
      option.click();
      await waitFor(isSelected, '选择外勤类型失败：' + label + '。');
    }

    async function writeExternalHours(input, model) {
      assertMounted();
      if (!input || input.disabled || input.readOnly) {
        throw new Error('页面的工时输入框不可用。');
      }
      input.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, HOURS);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.blur();
      await waitFor(
        () => Number(model.externalWorkHourCount) === 8 && input.value === HOURS,
        '页面未接受 8 小时，请检查外勤工时输入框。'
      );
    }

    async function fillTask(task, city) {
      assertMounted();
      const { form, entry } = task;
      const model = task.model;

      if (model.matterType === 0) {
        const value = projectExternalType(entry, city);
        const label = value === -1 ? '无' : value === 0 ? '市内' : '市外';
        await selectExternalType(form, model, label, value);
        assertMounted();
        if (value !== -1) {
          const hourInputs = () => form.querySelectorAll('.fillInput .el-form-item input.el-input__inner');
          const externalInput = await waitFor(() => hourInputs()[1], '选择外勤类型后没有出现外勤工时输入框。');
          await writeExternalHours(externalInput, model);
        }
      }
    }

    function weekCells(row, index) {
      const week = row.querySelector('.weekRight');
      if (!week) throw new Error('项目 ' + String(index).padStart(2, '0') + ' 没有周工时区域。');
      const cells = Array.from(week.children).filter(child =>
        child.classList.contains('weekTag') || child.classList.contains('weekTag2')
      );
      if (cells.length !== 7) throw new Error('项目 ' + String(index).padStart(2, '0') + ' 的周工时区域不是 7 天。');
      return cells;
    }

    // 记录脚本修改前的值；重新分配时，可还原不再需要脚本填写的日期。
    const modelFields = ['externalWorkType', 'externalWorkHourCount', 'isExternalWorkHour'];

    function snapshot(model) {
      return modelFields.map(key => ({
        key,
        present: Object.prototype.hasOwnProperty.call(model, key),
        value: model[key],
      }));
    }

    function sameSnapshot(model, values) {
      return values.every(item =>
        Object.prototype.hasOwnProperty.call(model, item.key) === item.present &&
        Object.is(model[item.key], item.value)
      );
    }

    function restoreRemovedTasks(targetModels, affectedDays) {
      for (const [model, record] of applied) {
        if (!affectedDays.has(record.day)) continue;
        if (targetModels.has(model)) continue;
        const component = record.form.__vue__;
        if (record.form.isConnected && component && component.model === model && sameSnapshot(model, record.after)) {
          for (const item of record.before) {
            if (item.present) component.$set(model, item.key, item.value);
            else if (Object.prototype.hasOwnProperty.call(model, item.key)) component.$delete(model, item.key);
          }
        }
        applied.delete(model);
      }
    }

    async function applyWorkTask(task, city) {
      let record = applied.get(task.model);
      if (!record || !sameSnapshot(task.model, record.after)) {
        record = { form: task.form, before: snapshot(task.model) };
      }
      try {
        await fillTask(task, city);
      } finally {
        record.form = task.form;
        record.day = task.day;
        record.after = snapshot(task.model);
        applied.set(task.model, record);
      }
    }

    async function fill() {
      const card = getWeekCard();
      const city = cityInput.value.trim() || '深圳';
      const cityChanged = syncProjectCity(city);
      const entries = getProjectEntries(card);
      const rows = entries.map(entry => entry.row);
      showProjects();

      if (!rows.length) throw new Error('当前周没有项目或事项，无法填写工时。');
      const planText = planInput.value.trim();
      const { schedule, affectedDays, explicitDays } = buildSchedule(rows, planText);
      if (cityChanged) for (let day = 1; day <= 7; day++) affectedDays.add(day);

      const tasks = [];
      const leaveTasks = [];
      const errors = [];
      const cellCache = new Map();
      function cellsFor(index) {
        if (!cellCache.has(index)) cellCache.set(index, weekCells(rows[index - 1], index));
        return cellCache.get(index);
      }
      for (const day of affectedDays) {
        const rule = schedule[day - 1];
        if (!rule) continue;
        if (rule.type === 'leave') {
          rows.forEach((row, rowIndex) => {
            const index = rowIndex + 1;
            const name = String(index).padStart(2, '0') + ' ' + WEEKDAYS[day - 1];
            const cells = cellsFor(index);
            const inputs = cells[day - 1].querySelectorAll('form.el-form > .fillInput');
            if (!inputs.length) return;
            if (inputs.length !== 1) {
              errors.push(name + '：有多个可填写工时表单。');
              return;
            }
            const form = inputs[0].parentElement;
            try {
              const model = getFormModel(form);
              if (model.matterType === 0) leaveTasks.push({ form, model, name, day });
            } catch (error) {
              errors.push(name + '：' + error.message);
            }
          });
          continue;
        }
        for (const index of rule.projects) {
          const name = String(index).padStart(2, '0') + ' ' + WEEKDAYS[day - 1];
          const row = rows[index - 1];
          if (!row) {
            errors.push(name + '：当前页面没有该项目，请填写新的安排。');
            continue;
          }
          const inputs = cellsFor(index)[day - 1].querySelectorAll('form.el-form > .fillInput');
          if (!inputs.length) {
            if (explicitDays.has(day)) errors.push(name + '：页面没有可填写工时表单。');
            continue;
          }
          if (inputs.length !== 1) {
            errors.push(name + '：有多个可填写工时表单。');
            continue;
          }
          const form = inputs[0].parentElement;
          try {
            tasks.push({ entry: entries[index - 1], form, model: getFormModel(form), name, day });
          } catch (error) {
            errors.push(name + '：' + error.message);
          }
        }
      }

      restoreRemovedTasks(new Set(tasks.map(task => task.model)), affectedDays);

      let leaveCount = 0;
      for (const task of leaveTasks) {
        assertMounted();
        showStatus('正在设置 ' + task.name + ' 的请假外勤类型');
        try {
          await selectExternalType(task.form, task.model, '无', -1);
          leaveCount += 1;
        } catch (error) {
          errors.push(task.name + '：' + error.message);
        }
      }

      let filled = 0;
      for (const task of tasks) {
        assertMounted();
        showStatus('正在填写 ' + task.name + '（' + (filled + 1) + '/' + tasks.length + '）');
        try {
          await applyWorkTask(task, city);
          filled += 1;
        } catch (error) {
          errors.push(task.name + '：' + error.message);
        }
      }

      assertMounted();
      if (errors.length) {
        throw new Error('已填写 ' + filled + ' 项，以下日期未完成：\n' + errors.join('\n'));
      }
      activeSchedule = schedule;
      cityInput.value = city;
      return { filled, leaveCount };
    }

    function setBusy(busy) {
      running = busy;
      actionButtons.forEach(button => { button.disabled = busy; });
      cityInput.disabled = busy;
      planInput.disabled = busy;
      for (const control of projectControls) {
        control.inside.disabled = busy;
        control.outside.disabled = busy;
      }
    }

    async function updateProjectSelections(projectIndex) {
      assertMounted();
      if (running) return;
      if (!activeSchedule) {
        showStatus(projectIndex === null ? 'Base 城市已修改，所有项目已重新判断。' : '已记住该项目的外勤类型。');
        return;
      }
      setBusy(true);
      try {
        const entries = getProjectEntries(getWeekCard());
        const city = cityInput.value.trim() || '深圳';
        const errors = [];
        let updated = 0;
        for (let day = 1; day <= 7; day++) {
          assertMounted();
          const rule = activeSchedule[day - 1];
          if (!rule || rule.type !== 'work') continue;
          for (const index of rule.projects) {
            assertMounted();
            if (projectIndex !== null && index !== projectIndex) continue;
            const entry = entries[index - 1];
            const name = String(index).padStart(2, '0') + ' ' + WEEKDAYS[day - 1];
            if (!entry) {
              errors.push(name + '：当前页面没有该项目。');
              continue;
            }
            if (entry.project.matterType !== 0 || !projectName(entry.row)) continue;
            const inputs = weekCells(entry.row, index)[day - 1].querySelectorAll('form.el-form > .fillInput');
            if (!inputs.length) continue;
            if (inputs.length !== 1) {
              errors.push(name + '：有多个可填写工时表单。');
              continue;
            }
            const form = inputs[0].parentElement;
            try {
              const task = { entry, form, model: getFormModel(form), name, day };
              showStatus('正在更新 ' + name + ' 的外勤类型');
              await applyWorkTask(task, city);
              updated += 1;
            } catch (error) {
              errors.push(name + '：' + error.message);
            }
          }
        }
        if (errors.length) {
          throw new Error('已更新 ' + updated + ' 项，以下日期未完成：\n' + errors.join('\n'));
        }
        showStatus(projectIndex === null
          ? 'Base 城市已修改，所有项目已重新判断并更新 ' + updated + ' 项。'
          : '已记住项目的外勤类型并更新 ' + updated + ' 项。');
      } catch (error) {
        showStatus(error.message, true);
      } finally {
        setBusy(false);
      }
    }

    function watchSubmitSuccess(component) {
      if (messageHooks.has(component)) return;
      const original = component.$message;
      if (typeof original !== 'function' || typeof original.success !== 'function') {
        throw new Error('无法监听页面的提交结果。');
      }
      const message = function (...args) { return original.apply(this, args); };
      Object.assign(message, original);
      message.success = function (...args) {
        const result = original.success.apply(original, args);
        if (args[0] === '提交成功') {
          const submission = pendingSubmissions.get(component);
          pendingSubmissions.delete(component);
          if (submission) {
            if (!submission.schedule) {
              showStatus('提交成功；请先使用“填写”生成安排，才能记忆项目和请假。', true);
            } else {
              try {
                localStorage.setItem(submissionKey, JSON.stringify(submission));
                savedSubmission = submission;
                savedCity = submission.city;
                showStatus('提交成功，已记住项目和请假安排。');
              } catch (error) {
                showStatus('提交成功，但保存安排失败：' + error.message, true);
              }
            }
          }
          if (disposed && component.$message === message) component.$message = original;
        }
        return result;
      };
      component.$message = message;
      messageHooks.set(component, { message, original });
    }

    function handlePageSubmitClick(event) {
      const button = event.target.closest('button.calendarFooterButton');
      if (!button) return;
      try {
        const card = getWeekCard();
        if (card.parentElement.querySelector('button.calendarFooterButton') !== button) return;
        const component = card.parentElement.__vue__;
        if (!component) throw new Error('找不到页面的提交组件。');
        watchSubmitSuccess(component);
        pendingSubmissions.set(component, {
          city: cityInput.value.trim() || '深圳',
          schedule: activeSchedule ? cloneSchedule(activeSchedule) : null,
        });
      } catch (error) {
        showStatus('无法记忆本次提交：' + error.message, true);
      }
    }
    document.addEventListener('click', handlePageSubmitClick, true);

    function submit() {
      const card = getWeekCard();
      const button = card.parentElement.querySelector('button.calendarFooterButton');
      if (!button || button.disabled) throw new Error('页面的提交按钮不可用。');
      button.click();
    }

    async function run(action) {
      if (running) return;
      setBusy(true);
      try {
        if (action === 'submit') {
          submit();
          showStatus('已触发页面提交，请查看页面的提交结果。');
        } else {
          const { filled, leaveCount } = await fill();
          const summary = '填写 ' + filled + ' 项' + (leaveCount ? '，' + leaveCount + ' 项请假日外勤为无' : '');
          if (action === 'fill-submit') {
            submit();
            showStatus('已' + summary + '，已触发页面提交，请查看页面的提交结果。');
          } else if (action === 'auto') {
            showStatus('已自动' + summary + '。');
          } else {
            showStatus('已' + summary + '。');
          }
        }
      } catch (error) {
        showStatus(error.message, true);
      } finally {
        setBusy(false);
      }
    }

    function cancelAutoFill() {
      if (autoObserver) {
        autoObserver.disconnect();
        autoObserver = null;
      }
    }

    for (const input of [cityInput, planInput]) {
      input.addEventListener('input', cancelAutoFill);
    }
    cityInput.addEventListener('change', () => {
      try {
        if (syncProjectCity(cityInput.value.trim() || '深圳')) {
          refreshProjectControls();
          updateProjectSelections(null);
        }
      } catch (error) {
        showStatus('更新 Base 城市失败：' + error.message, true);
      }
    });
    for (const button of actionButtons) {
      button.addEventListener('click', () => {
        cancelAutoFill();
        run(button.dataset.action);
      });
    }

    function autoFillWhenReady() {
      const workHour = document.querySelector('.workHour');
      const card = workHour && workHour.querySelector('.weekCard');
      if (!card || card.getClientRects().length === 0) return;
      if (Array.from(workHour.querySelectorAll('.el-loading-mask')).some(mask => mask.getClientRects().length)) return;
      cancelAutoFill();
      run('auto');
    }

    autoObserver = new MutationObserver(autoFillWhenReady);
    autoObserver.observe(document.documentElement, {
      childList: true,
      attributes: true,
      attributeFilter: ['class', 'style'],
      subtree: true,
    });
    autoFillWhenReady();
    return () => {
      disposed = true;
      cancelAutoFill();
      document.removeEventListener('click', handlePageSubmitClick, true);
      for (const [component, hook] of messageHooks) {
        if (!pendingSubmissions.has(component) && component.$message === hook.message) {
          component.$message = hook.original;
        }
      }
      host.remove();
    };
  }

  // 站点使用 history 路由；监听站内跳转，仅在工时页挂载助手。
  const targetPath = '/workTimeFill';
  let unmountAssistant = null;

  function updateRoute() {
    if (location.pathname === targetPath) {
      if (!unmountAssistant) {
        try {
          unmountAssistant = mountAssistant();
        } catch (error) {
          const host = document.getElementById('tzcpa-worktime-helper');
          if (host) host.remove();
          console.error('工时助手加载失败：', error);
        }
      }
    } else if (unmountAssistant) {
      unmountAssistant();
      unmountAssistant = null;
    }
  }

  for (const method of ['pushState', 'replaceState']) {
    const original = history[method];
    history[method] = function (...args) {
      const result = original.apply(this, args);
      updateRoute();
      return result;
    };
  }
  window.addEventListener('popstate', updateRoute);
  updateRoute();
})();
