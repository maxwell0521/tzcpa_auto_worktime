// ==UserScript==
// @name         tzcpa_auto_worktime
// @namespace    tzcpa.worktime
// @version      1.7.2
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

  // 创建工时助手，恢复本地配置并注册页面事件。
  function mountAssistant() {
    let disposed = false;  // 当前助手是否已因离开工时页而卸载。

    // 检查助手是否仍在工时页，离开后停止继续操作。
    function assertMounted() {
      if (disposed) throw new Error('已离开工时填报页面。');
    }

    const STORAGE_PREFIX = 'tzcpa-worktime-helper.';  // 本地存储键的统一前缀。
    const WEEKDAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];  // 星期编号 1～7 对应的中文名称。
    const DAILY_HOURS = 8;  // 每个工作日由项目外勤和请假共同分配的工时总数。

    const host = document.createElement('div');  // 承载助手界面的宿主元素。
    host.id = 'tzcpa-worktime-helper';
    const shadow = host.attachShadow({ mode: 'open' });  // 隔离助手样式与页面样式的 Shadow DOM。
    shadow.innerHTML = `
    <style>
      :host { all: initial; --accent: #C9EC51; }
      * { box-sizing: border-box; }
      .container {
        position: fixed; right: 50px; bottom: 50px; z-index: 2147483647;
        color: #242a19; font: 14px/1.5 -apple-system, BlinkMacSystemFont, "Microsoft YaHei", sans-serif;
      }
      .panel {
        width: min(360px, calc(100vw - 40px)); max-height: calc(100vh - 100px);
        overflow: auto; margin-bottom: 10px; padding: 16px;
        background: #fff; border: 1px solid #dce5ca; border-radius: 12px;
        box-shadow: 0 8px 30px rgba(35, 45, 20, .2);
      }
      [hidden] { display: none !important; }
      h2 { margin: 0 0 12px; font-size: 16px; }
      label { display: block; margin: 10px 0 4px; font-weight: 600; }
      .field-row { display: flex; align-items: center; gap: 7px; }
      .field-row input {
        display: block; flex: 1; min-width: 0; height: 34px; padding: 5px 8px;
        border: 1px solid #cbd7b0; border-radius: 5px; background: white;
        color: #242a19; font: inherit;
      }
      .field-row input:focus { border-color: var(--accent); outline: 2px solid #e2f5ac; }
      .field-row input:read-only { background: #edf2e4; color: #68735b; }
      .city-edit { flex: 0 0 auto; padding: 6px 9px; background: var(--accent); color: #242a19; }
      .projects, .leave-row { background: #f3f7e8; font-size: 12px; overflow-wrap: anywhere; }
      .projects {
        max-height: 220px; overflow: auto; margin: 6px 0 0; padding: 8px;
        border-radius: 5px 5px 0 0;
      }
      .project-row { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; padding: 3px 0; }
      .project-title { flex: 1 1 155px; min-width: 0; overflow-wrap: anywhere; }
      .project-options { display: flex; flex: 0 0 auto; align-items: center; gap: 8px; white-space: nowrap; }
      .project-options label { display: inline-flex; align-items: center; gap: 3px; margin: 0; font-weight: normal; }
      .project-options input { width: 13px; height: 13px; margin: 0; accent-color: var(--accent); }
      .project-days { display: flex; flex: 0 0 100%; gap: 5px; }
      .project-days label { position: relative; margin: 0; font-weight: normal; }
      .project-days input { position: absolute; width: 1px; height: 1px; margin: 0; opacity: 0; }
      .project-days span {
        display: block; width: 27px; height: 25px; border: 1px solid #cbd7b0;
        border-radius: 4px; background: #fff; color: #5c6b4c; line-height: 23px;
        text-align: center; cursor: pointer;
      }
      .project-days input:checked + span { border-color: var(--accent); background: var(--accent); color: #242a19; }
      .project-days input:indeterminate + span { border-color: var(--accent); background: #edf7cd; color: #242a19; }
      .project-days input:focus-visible + span { outline: 2px solid #a1be40; outline-offset: 2px; }
      .project-days input:disabled + span { opacity: .4; cursor: not-allowed; }
      .project-days input[data-available="false"] + span { border-color: #cbd7b0; background: #fff; color: #5c6b4c; }
      .project-days .select-all { margin-left: auto; }
      .project-days .select-all span { width: 42px; }
      .leave-row {
        display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px;
        padding: 11px 8px; border-top: 1px solid #dce5ca; border-radius: 0 0 5px 5px;
      }
      .actions { display: flex; align-items: center; gap: 8px; margin-top: 14px; }
      .city-block { flex: 1; min-width: 0; }
      .city-block label { flex: 0 0 auto; margin: 0; white-space: nowrap; }
      .city-block .field-row::after { content: ''; flex: 1; min-width: 0; }
      button {
        border: 0; border-radius: 6px; cursor: pointer; font: inherit;
      }
      .actions > button { flex: 0 0 auto; height: 34px; padding: 6px 12px; background: var(--accent); color: #242a19; }
      .toggle { background: var(--accent); color: #242a19; }
      button:disabled { cursor: wait; opacity: .55; }
      .status { min-height: 20px; margin-top: 9px; color: #4f5c43; white-space: pre-wrap; overflow-wrap: anywhere; }
      .status.error { color: #b42318; }
      .toggle { display: block; margin-left: auto; padding: 9px 16px; box-shadow: 0 4px 16px rgba(35, 45, 20, .25); }
    </style>
    <div class="container">
      <section class="panel" hidden aria-label="工时填报助手">
        <h2>工时填报助手</h2>
        <div class="projects" aria-label="当前项目顺序"></div>
        <div class="leave-row" aria-label="请假星期"></div>

        <div class="actions">
          <div class="city-block">
            <div class="field-row">
              <label for="base-city">Base地:</label>
              <input id="base-city" type="text" placeholder="例如：深圳" autocomplete="off" readonly>
              <button type="button" class="city-edit">修改</button>
            </div>
          </div>
          <button type="button" class="submit-button">提交</button>
        </div>
        <div class="status" role="status" aria-live="polite"></div>
      </section>
      <button type="button" class="toggle" aria-expanded="false">工时助手</button>
    </div>`;
    document.body.appendChild(host);

    const panel = shadow.querySelector('.panel');  // 悬浮助手的展开面板。
    const toggle = shadow.querySelector('.toggle');  // 控制面板展开与收起的悬浮按钮。
    const cityInput = shadow.querySelector('#base-city');  // 显示和编辑 Base 城市的输入框。
    const cityEdit = shadow.querySelector('.city-edit');  // 解锁或锁定 Base 城市输入框的按钮。
    const projectList = shadow.querySelector('.projects');  // 展示当前项目及其星期框的区域。
    const leaveList = shadow.querySelector('.leave-row');  // Base地上方展示请假星期框的区域。
    const status = shadow.querySelector('.status');  // 向用户展示进度和错误的区域。
    const submitButton = shadow.querySelector('.submit-button');  // 触发工时页面提交的助手按钮。
    const submissionKey = STORAGE_PREFIX + 'last-submission';  // 提交成功后的城市和安排所使用的存储键。
    const scheduleKey = STORAGE_PREFIX + 'last-schedule';  // 即时保存项目与请假安排所使用的存储键。
    const storedSubmission = localStorage.getItem(submissionKey);  // 本地保存的上次成功提交记录的原始字符串。
    let savedSubmission = storedSubmission ? JSON.parse(storedSubmission) : null;  // 解析后的上次成功提交记录。
    const storedSchedule = localStorage.getItem(scheduleKey);  // 本地即时保存的安排的原始字符串。
    const storedScheduleData = storedSchedule ? JSON.parse(storedSchedule) : null;  // 解析后的即时安排及其项目顺序。
    let savedSchedule = storedScheduleData ? (Array.isArray(storedScheduleData) ? storedScheduleData : storedScheduleData.schedule) : savedSubmission && savedSubmission.schedule;  // 上次保存的七天项目和请假安排。
    let scheduleProjectCodes = storedScheduleData && !Array.isArray(storedScheduleData) ? storedScheduleData.projectCodes : null;  // 保存安排时各行对应的项目编号。
    let scheduleWarning = '';  // 上次安排中无法匹配当前项目时显示的提示。
    let savedCity = savedSubmission ? savedSubmission.city : localStorage.getItem(STORAGE_PREFIX + 'city') || '深圳';  // 上次成功提交的 Base 城市，首次默认为深圳。
    const projectChoicesKey = STORAGE_PREFIX + 'project-external-types';  // 项目手动市内市外选择所使用的存储键。
    const storedProjectChoices = localStorage.getItem(projectChoicesKey);  // 本地保存的项目外勤选择的原始字符串。
    const projectChoiceState = storedProjectChoices  // 已保存的 Base 城市及各项目手动选择。
      ? JSON.parse(storedProjectChoices)
      : { city: savedCity, choices: [] };
    let projectChoiceCity = projectChoiceState.city;  // 当前项目手动选择所属的 Base 城市。
    let projectChoices = new Map(projectChoiceState.choices);  // 按项目编号记录手动市内市外选择的映射。
    localStorage.removeItem(STORAGE_PREFIX + 'plan');
    const applied = new Map();  // 记录脚本修改过的表单及修改前后的外勤字段。
    const messageHooks = new Map();  // 记录已监听提交结果的页面组件和原消息方法。
    const pendingSubmissions = new WeakMap();  // 按页面组件暂存等待提交结果的安排。
    let activeSchedule = null;  // 当前页面正在使用的七天安排。
    let autoObserver;  // 等待工时页面加载完成的 DOM 观察器。
    let running = false;  // 是否正在执行填写、提交或单项更新。

    // 向用户展示 message；isError 为真时显示错误样式。
    function showStatus(message, isError = false) {
      status.textContent = message;
      status.classList.toggle('error', isError);
    }

    cityInput.value = savedCity;

    // 获取当前可见的工时周视图。
    function getWeekCard() {
      assertMounted();
      const card = document.querySelector('.workHour .weekCard');  // 当前工时周视图的页面元素。
      if (!card || card.getClientRects().length === 0) {
        throw new Error('请先切换到工时填报的周视图。');
      }
      return card;
    }

    // 从周视图 card 中读取页面实际显示的项目行。
    function getProjectRows(card) {
      return Array.from(card.querySelectorAll('.weekBody .role-section > ul.infinite-list > li'));
    }

    // 按页面顺序合并 Vue 项目数据和对应的项目行。
    function getProjectEntries(card) {
      const rows = getProjectRows(card);  // 按页面显示顺序排列的项目行。
      if (!rows.length) return [];
      const component = card.parentElement.__vue__;  // 当前页面元素关联的 Vue 组件。
      if (!component || !Array.isArray(component.partnerProjects) ||
          !Array.isArray(component.reviewerProjects) || !Array.isArray(component.otherProjects)) {
        throw new Error('无法读取页面的项目列表。');
      }
      const projects = [...component.partnerProjects, ...component.reviewerProjects, ...component.otherProjects];  // 页面三个角色分组中的全部项目数据。
      if (projects.length !== rows.length) throw new Error('项目列表与页面显示不一致。');
      return rows.map((row, index) => ({ row, project: projects[index], index: index + 1 }));
    }

    // 读取项目行 row 中展示的完整项目名称。
    function projectName(row) {
      const name = row.querySelector('.itemDiv .projectName');  // 页面中显示项目名称的元素。
      return name ? name.textContent.trim() : '';
    }

    // 读取页面提供的项目编号，用于记忆项目选择。
    function projectCode(project) {
      if (project.matterCode === null || project.matterCode === undefined || project.matterCode === '') {
        throw new Error('页面项目缺少项目编号，无法记忆市内市外。');
      }
      return String(project.matterCode);
    }

    // 读取页面每一行的项目编号，缺少编号时保留空值。
    function projectOrder(entries) {
      return entries.map(entry => {
        const code = entry.project.matterCode;  // 页面项目数据中的原始项目编号。
        return code === null || code === undefined || code === '' ? null : String(code);
      });
    }

    // 项目顺序变化时按真实项目编号重新对应星期，找不到的项目不填入其他行。
    function syncScheduleProjects(entries) {
      const currentCodes = projectOrder(entries);  // 当前页面按显示顺序排列的项目编号。
      if (!scheduleProjectCodes) {
        scheduleProjectCodes = currentCodes;
        return;
      }
      if (currentCodes.length === scheduleProjectCodes.length &&
          currentCodes.every((code, index) => code === scheduleProjectCodes[index])) return;

      const oldCodes = scheduleProjectCodes;  // 安排保存或上次渲染时的项目顺序。
      const missing = new Set();  // 当前页面找不到或无法唯一确定的项目编号。
      const remap = schedule => schedule && schedule.map(rule => {  // 按当前项目顺序转换一份七天安排。
        if (!rule || rule.type === 'leave') return rule;
        const projects = [];  // 按当前页面顺序重新定位后的项目编号。
        for (const index of rule.projects) {  // index 是原安排中的项目行编号。
          const code = oldCodes[index - 1];  // 原项目行对应的真实项目编号。
          const matches = [];  // 当前页面中该项目编号对应的行位置。
          currentCodes.forEach((current, position) => {
            if (code !== null && code !== undefined && current === code) matches.push(position + 1);
          });
          if (matches.length === 1) projects.push(matches[0]);
          else missing.add(code || '原项目（缺少编号）');
        }
        if (projects.length) return rule.leave ? { type: 'work', projects, leave: true } : { type: 'work', projects };
        return rule.leave ? { type: 'leave' } : null;
      });
      activeSchedule = remap(activeSchedule);
      savedSchedule = remap(savedSchedule);
      scheduleProjectCodes = currentCodes;
      if (missing.size) {
        scheduleWarning = '上次安排中的项目 ' + [...missing].join('、') + ' 在当前页面不存在或无法唯一匹配，已跳过，请重新点选星期。';
        showStatus(scheduleWarning, true);
      }
    }

    // Base 城市变化时清除所有项目旧的手动外勤选择。
    function syncProjectCity(city) {
      if (projectChoiceCity === city) return false;
      localStorage.setItem(projectChoicesKey, JSON.stringify({ city, choices: [] }));
      projectChoiceCity = city;
      projectChoices = new Map();
      return true;
    }

    // 立即保存 project 的手动市内或市外选择 value。
    function saveProjectChoice(project, value) {
      const choices = new Map(projectChoices);  // 项目手动外勤选择的映射副本。
      choices.set(projectCode(project), value);
      localStorage.setItem(projectChoicesKey, JSON.stringify({ city: projectChoiceCity, choices: [...choices] }));
      projectChoices = choices;
    }

    // 优先使用项目手动选择，否则按项目名称与 city 判断外勤类型。
    function projectExternalType(entry, city) {
      const name = projectName(entry.row);  // 页面中显示的完整项目名称。
      if (entry.project.matterType !== 0 || !name) return -1;
      const code = projectCode(entry.project);  // 页面提供的项目编号，用于识别项目。
      if (projectChoices.has(code)) return projectChoices.get(code);
      return name.includes(city) ? 0 : 1;
    }

    let projectControls = [];  // 项目行中的市内市外和星期控件。
    let leaveControls = [];  // 请假行中七个星期控件。
    let leaveAll = null;  // 请假行最右侧的全选框。

    // 根据本行可填写星期的状态，同步全选框和半选状态。
    function refreshAllDays(input, days) {
      const availableDays = days.filter(day => day.available);  // 本行可以填写的星期控件。
      const checkedDays = availableDays.filter(day => day.input.checked);  // 本行已选中的可填写星期。
      input.checked = availableDays.length > 0 && checkedDays.length === availableDays.length;
      input.indeterminate = checkedDays.length > 0 && checkedDays.length < availableDays.length;
      input.disabled = running || !cityInput.readOnly || availableDays.length === 0;
    }

    // 根据当前安排和外勤类型同步项目框、请假框与禁用状态。
    function refreshProjectControls() {
      const city = cityInput.value.trim() || '深圳';  // 本次使用的 Base 城市，空值按深圳处理。
      const schedule = activeSchedule || savedSchedule;  // 当前七天的项目与请假安排。
      for (const control of projectControls) {  // control 是当前项目的控件集合。
        const selected = projectExternalType(control.entry, city);  // 项目外勤类型：-1 为无、0 为市内、1 为市外。
        if (control.inside) control.inside.checked = selected === 0;
        if (control.outside) control.outside.checked = selected === 1;
        control.days.forEach((day, index) => {
          const rule = schedule && schedule[index];  // 某一天的安排，可以是项目、请假或空。
          day.input.checked = !!rule && rule.type === 'work' && rule.projects.includes(control.entry.index);
          day.input.disabled = running || !cityInput.readOnly || !day.available;
        });
        refreshAllDays(control.all, control.days);
      }
      leaveControls.forEach((day, index) => {
        const rule = schedule && schedule[index];  // 某一天的安排，可以是项目、请假或空。
        day.input.checked = !!rule && (rule.type === 'leave' || !!rule.leave);
        day.input.disabled = running || !cityInput.readOnly || !day.available;
      });
      if (leaveAll) refreshAllDays(leaveAll, leaveControls);
    }

    // 创建一行星期最右侧的全选框，选择变化时调用 onChange。
    function createAllDaysControl(description, onChange) {
      const option = document.createElement('label');  // 全选框的标签容器。
      const input = document.createElement('input');  // 可全选或取消本行星期的复选框。
      const text = document.createElement('span');  // 全选框中显示的文字。
      option.className = 'select-all';
      input.type = 'checkbox';
      input.setAttribute('aria-label', description + '全选可填写的星期');
      input.addEventListener('change', () => {
        cancelAutoFill();
        onChange(input.checked);
      });
      text.textContent = '全选';
      option.appendChild(input);
      option.appendChild(text);
      return { option, input };
    }

    // 按页面实际项目生成项目名称、市内市外、星期和请假控件。
    function showProjects() {
      projectList.replaceChildren();
      leaveList.replaceChildren();
      projectControls = [];
      leaveControls = [];
      leaveAll = null;
      try {
        const entries = getProjectEntries(getWeekCard());  // 页面项目行、项目数据及显示编号组成的列表。
        if (!entries.length) {
          projectList.textContent = '当前周没有项目或事项。';
          return;
        }
        const city = cityInput.value.trim() || '深圳';  // 本次使用的 Base 城市，空值按深圳处理。
        syncScheduleProjects(entries);
        if (cityInput.readOnly) syncProjectCity(city);
        // 为每一行建立缩略项目名，并保留悬浮可见的完整名称。
        entries.forEach(entry => {
          const name = projectName(entry.row);  // 当前项目的完整名称。
          const characters = Array.from(name || '无项目名称');  // 按 Unicode 字符拆分的项目名称。
          const line = document.createElement('div');  // 当前项目在助手中的容器。
          line.className = 'project-row';
          const title = document.createElement('span');  // 展示项目缩略名称的元素。
          title.className = 'project-title';
          title.title = name || '无项目名称';
          title.textContent = characters.length > 20 ? characters.slice(0, 20).join('') + '…' : characters.join('');
          title.setAttribute('aria-label', name || '无项目名称');
          line.appendChild(title);

          const selected = projectExternalType(entry, city);  // 项目外勤类型：-1 为无、0 为市内、1 为市外。
          const options = document.createElement('div');  // 当前项目的市内市外选择区域。
          options.className = 'project-options';
          const inputs = [];  // 当前项目的市内与市外单选框。
          if (selected === -1) {
            options.textContent = '无';
          } else {
            for (const [label, value] of [['市内', 0], ['市外', 1]]) {  // label 是选项文字，value 是页面使用的外勤类型值。
              const option = document.createElement('label');  // 当前外勤选项的标签元素。
              const input = document.createElement('input');  // 当前市内或市外单选框。
              input.type = 'radio';
              input.name = 'project-' + entry.index;
              input.value = String(value);
              input.checked = selected === value;
              input.disabled = running || !cityInput.readOnly;
              // 用户选择市内或市外后，保存选择并立即更新已安排的日期。
              input.addEventListener('change', () => {
                if (!input.checked) return;
                try {
                  const code = projectCode(entry.project);  // 页面提供的项目编号，用于识别项目。
                  const current = getProjectEntries(getWeekCard()).find(candidate =>  // 按真实项目编号重新定位到的当前页面项目。
                    candidate.project.matterType === 0 && String(candidate.project.matterCode) === code
                  );
                  if (!current) {
                    showProjects();
                    throw new Error('项目列表已变化，请重新选择。');
                  }
                  const cityChanged = syncProjectCity(cityInput.value.trim() || '深圳');  // 当前 Base 城市是否发生变化。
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
              const text = document.createElement('span');  // 当前选择项显示的文字元素。
              text.textContent = label;
              option.appendChild(text);
              options.appendChild(option);
              inputs.push(input);
            }
          }
          line.appendChild(options);

          // 按页面已有表单的可用情况创建周一至周日的星期框。
          const days = document.createElement('div');  // 当前项目的星期选择区域。
          days.className = 'project-days';
          const cells = weekCells(entry.row);  // 当前项目一周七个日期的页面格子。
          const dayControls = cells.map((cell, index) => {  // 当前项目七个星期的控件与可用状态。
            const option = document.createElement('label');  // 当前项目星期框的标签元素。
            const input = document.createElement('input');  // 当前项目的一个星期复选框。
            const text = document.createElement('span');  // 当前选择项显示的文字元素。
            const available = selected !== -1 && cell.querySelectorAll('form.el-form > .fillInput').length === 1;  // 当前星期是否存在可操作的工时表单。
            input.type = 'checkbox';
            input.dataset.available = String(available);
            input.setAttribute('aria-label', (name || '无项目名称') + ' ' + WEEKDAYS[index]);
            input.disabled = running || !cityInput.readOnly || !available;
            input.addEventListener('change', () => {
              cancelAutoFill();
              updateProjectDay(entry, index + 1, input.checked);
            });
            text.textContent = String(index + 1);
            option.appendChild(input);
            option.appendChild(text);
            days.appendChild(option);
            return { input, available };
          });
          const all = createAllDaysControl((name || '无项目名称') + ' ', checked =>  // 当前项目的全选框。
            updateAllDays(dayControls, checked, (day, value) => updateProjectDay(entry, day, value, true), name || '无项目名称')
          );
          days.appendChild(all.option);
          line.appendChild(days);
          projectControls.push({ entry, inside: inputs[0], outside: inputs[1], days: dayControls, all: all.input });
          projectList.appendChild(line);
        });
        // 在 Base地上方创建请假标题与七个星期框。
        const leaveTitle = document.createElement('span');  // 请假区域的标题。
        leaveTitle.className = 'project-title';
        leaveTitle.textContent = '请假';
        leaveList.appendChild(leaveTitle);
        const leaveDays = document.createElement('div');  // 请假星期框的容器。
        leaveDays.className = 'project-days';
        leaveControls = WEEKDAYS.map((weekday, index) => {
          const option = document.createElement('label');  // 当前请假星期框的标签元素。
          const input = document.createElement('input');  // 当前请假星期复选框。
          const text = document.createElement('span');  // 当前选择项显示的文字元素。
          const available = entries.some(entry => entry.project.matterType === 0 &&  // 当前星期是否存在可操作的工时表单。
            weekCells(entry.row)[index].querySelectorAll('form.el-form > .fillInput').length === 1);
          input.type = 'checkbox';
          input.dataset.available = String(available);
          input.setAttribute('aria-label', '请假 ' + weekday);
          input.disabled = running || !cityInput.readOnly || !available;
          input.addEventListener('change', () => {
            cancelAutoFill();
            updateLeaveDay(index + 1, input.checked);
          });
          text.textContent = String(index + 1);
          option.appendChild(input);
          option.appendChild(text);
          leaveDays.appendChild(option);
          return { input, available };
        });
        const allLeave = createAllDaysControl('请假 ', checked =>  // 请假行的全选框。
          updateAllDays(leaveControls, checked, (day, value) => updateLeaveDay(day, value, true), '请假')
        );
        leaveAll = allLeave.input;
        leaveDays.appendChild(allLeave.option);
        leaveList.appendChild(leaveDays);
        refreshProjectControls();
      } catch (error) {
        projectList.textContent = error.message;
      }
    }

    // 展开面板时重新读取当前页面项目；再次点击时收起面板。
    toggle.addEventListener('click', () => {
      panel.hidden = !panel.hidden;
      toggle.setAttribute('aria-expanded', String(!panel.hidden));
      if (!panel.hidden) showProjects();
    });

    // 复制七天安排，避免后续修改影响已保存的数据。
    function cloneSchedule(schedule) {
      return schedule.map(day => day && (day.type === 'leave'
        ? { type: 'leave' }
        : day.leave
          ? { type: 'work', projects: [...day.projects], leave: true }
          : { type: 'work', projects: [...day.projects] }));
    }

    // 立即保存七天安排及项目编号顺序，供下次按项目恢复。
    function saveSchedule(schedule, codes = scheduleProjectCodes) {
      const copy = cloneSchedule(schedule);  // 保存前复制的七天安排。
      localStorage.setItem(scheduleKey, JSON.stringify({ schedule: copy, projectCodes: codes }));
      savedSchedule = copy;
      scheduleProjectCodes = codes;
      scheduleWarning = '';
    }

    // 恢复已有安排；首次且仅有一个项目时安排该项目的整周。
    function buildSchedule(rows) {
      const previous = activeSchedule || savedSchedule;  // 当前已填写或本地已保存的安排。
      if (previous) {
        return cloneSchedule(previous);
      }
      if (rows.length === 1) {
        return Array.from({ length: 7 }, () => ({ type: 'work', projects: [1] }));
      }
      throw new Error('当前页面有多个项目，请点选项目下方的星期。');
    }

    // 等待 read 返回有效结果；超时显示 description。
    function waitFor(read, description) {
      return new Promise((resolve, reject) => {
        const deadline = Date.now() + 2000;  // 等待页面更新的截止时间。
        // 重复检查页面更新结果，直到成功、超时或助手卸载。
        function check() {
          if (disposed) return reject(new Error('已离开工时填报页面。'));
          const value = read();  // 本次读取页面得到的检查结果。
          if (value) return resolve(value);
          if (Date.now() >= deadline) return reject(new Error(description));
          setTimeout(check, 25);
        }
        check();
      });
    }

    // 读取页面 form 对应的 Vue 工时数据模型。
    function getFormModel(form) {
      const formComponent = form.__vue__;  // 页面工时表单关联的 Vue 组件。
      if (!formComponent || !formComponent.model || typeof formComponent.model.matterType !== 'number') {
        throw new Error('无法读取页面的工时表单。');
      }
      return formComponent.model;
    }

    // 通过页面下拉选项将 form 的外勤类型设为 label 和 value。
    async function selectExternalType(form, model, label, value) {
      assertMounted();
      const select = form.querySelector('.fillInput .el-select');  // 页面表单中的外勤类型下拉框。
      const selectInput = select && select.querySelector('input.el-input__inner');  // 页面外勤类型下拉框的输入元素。
      const component = select && select.__vue__;  // 当前页面元素关联的 Vue 组件。
      if (!selectInput || !component || !component.$refs.popper) {
        throw new Error('找不到页面的外勤类型选择框。');
      }
      const isSelected = () => value === -1  // 检查页面模型是否已选中目标外勤类型的函数。
        ? model.externalWorkType === -1 || model.externalWorkType == null
        : model.externalWorkType === value;
      if (isSelected()) return;
      if (selectInput.disabled) throw new Error('页面的外勤类型选择框不可用。');

      const dropdown = component.$refs.popper.$el;  // 页面外勤类型下拉选项所在的元素。
      const option = Array.from(dropdown.querySelectorAll('.el-select-dropdown__item'))  // 与目标外勤类型文字匹配的下拉选项。
        .find(item => item.textContent.trim() === label);
      if (!option || option.classList.contains('is-disabled')) {
        throw new Error('找不到可选的外勤类型：' + label + '。');
      }
      if (!component.visible) select.click();
      option.click();
      await waitFor(isSelected, '选择外勤类型失败：' + label + '。');
    }

    // 填写外勤工时，并检查页面外勤数据是否更新。
    async function writeExternalHours(input, hours, model) {
      assertMounted();
      if (!input || input.disabled || input.readOnly) {
        throw new Error('页面的外勤工时输入框不可用。');
      }
      const value = String(hours);  // 输入框应显示的外勤工时文字。
      input.focus();
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.blur();
      // 等待页面响应输入事件后再检查结果。
      await Promise.resolve();
      await waitFor(
        () => input.value === value && model.externalWorkHourCount !== null && model.externalWorkHourCount !== '' &&
          Number(model.externalWorkHourCount) === hours,
        '页面未接受 ' + hours + ' 小时，请检查外勤工时输入框。'
      );
    }

    // 按页面项目顺序平均分配一天的整数工时，余数优先分给靠前的项目。
    function distributeHours(tasks, hasLeave) {
      tasks.sort((left, right) => left.entry.index - right.entry.index);
      const count = tasks.length + (hasLeave ? 1 : 0);  // 当天参与分配的项目和请假数量。
      if (!count) return tasks;
      const base = Math.floor(DAILY_HOURS / count);  // 每个项目先分配的整数工时。
      const remainder = DAILY_HOURS % count;  // 再按顺序逐项分配的剩余工时。
      tasks.forEach((task, index) => { task.hours = base + (index < remainder ? 1 : 0); });
      return tasks;
    }

    // 按项目、Base 城市和分配工时填写 task 的外勤类型及外勤工时。
    async function fillTask(task, city) {
      assertMounted();
      const { form, entry } = task;  // form 是工时表单，entry 是对应项目数据。
      const model = task.model;  // 页面表单使用的 Vue 工时数据模型。

      if (model.matterType === 0) {
        const value = projectExternalType(entry, city);  // 当前项目应选择的外勤类型值。
        const label = value === -1 ? '无' : value === 0 ? '市内' : '市外';  // 外勤类型显示文字。
        await selectExternalType(form, model, label, value);
        assertMounted();
        if (value !== -1) {
          const hourInputs = () => form.querySelectorAll('.fillInput .el-form-item input.el-input__inner');  // 读取页面工时和外勤工时输入框的函数。
          const externalInput = await waitFor(() => hourInputs()[1], '选择外勤类型后没有出现外勤工时输入框。');  // 选择市内或市外后出现的外勤工时输入框。
          await writeExternalHours(externalInput, task.hours, model);
        }
      }
    }

    // 读取项目 row 中周一至周日的七个日期格。
    function weekCells(row) {
      const week = row.querySelector('.weekRight');  // 项目行右侧的一周工时区域。
      const name = projectName(row) || '无项目名称';  // 页面中显示的项目名称。
      if (!week) throw new Error(name + '没有周工时区域。');
      const cells = Array.from(week.children).filter(child =>  // 当前项目一周七个日期的页面格子。
        child.classList.contains('weekTag') || child.classList.contains('weekTag2')
      );
      if (cells.length !== 7) throw new Error(name + '的周工时区域不是 7 天。');
      return cells;
    }

    // 找到当天已选项目的可填写表单，并按项目顺序分配工时。
    function dayWorkTasks(entries, projects, day, hasLeave) {
      const tasks = [];  // 当天实际存在可填写表单的已选项目。
      for (const index of projects) {  // index 是当天已选项目的页面编号。
        const entry = entries[index - 1];  // 当前项目的页面行与项目数据。
        if (!entry) throw new Error('上次安排中的项目已不在当前页面，请重新点选星期。');
        const name = (projectName(entry.row) || '无项目名称') + ' ' + WEEKDAYS[day - 1];  // 用于提示的项目名称和星期。
        const inputs = weekCells(entry.row)[day - 1].querySelectorAll('form.el-form > .fillInput');  // 该项目当天可填写的表单内容。
        if (!inputs.length) continue;
        if (inputs.length !== 1) throw new Error(name + '：有多个可填写工时表单。');
        const form = inputs[0].parentElement;  // 当前项目当天的页面表单。
        tasks.push({ entry, form, model: getFormModel(form), name, day });
      }
      return distributeHours(tasks, hasLeave);
    }

    // 记录脚本修改前的值；重新分配时，可还原不再需要脚本填写的日期。
    const modelFields = ['externalWorkType', 'externalWorkHourCount', 'isExternalWorkHour'];  // 脚本会修改并记录快照的外勤字段。

    // 记录 model 中外勤字段的当前值及字段是否存在。
    function snapshot(model) {
      return modelFields.map(key => ({
        key,
        present: Object.prototype.hasOwnProperty.call(model, key),
        value: model[key],
      }));
    }

    // 检查 model 的外勤字段是否仍与记录 values 相同。
    function sameSnapshot(model, values) {
      return values.every(item =>
        Object.prototype.hasOwnProperty.call(model, item.key) === item.present &&
        Object.is(model[item.key], item.value)
      );
    }

    // 仅在字段未被用户另行修改时，还原不再属于目标安排的脚本填写。
    function restoreRemovedTasks(targetModels, affectedDays) {
      for (const [model, record] of applied) {  // model 是页面表单数据，record 是脚本的修改记录。
        if (!affectedDays.has(record.day)) continue;
        if (targetModels.has(model)) continue;
        const component = record.form.__vue__;  // 当前页面元素关联的 Vue 组件。
        if (record.form.isConnected && component && component.model === model && sameSnapshot(model, record.after)) {
          for (const item of record.before) {  // item 是修改前的单个外勤字段记录。
            if (item.present) component.$set(model, item.key, item.value);
            else if (Object.prototype.hasOwnProperty.call(model, item.key)) component.$delete(model, item.key);
          }
        }
        applied.delete(model);
      }
    }

    // 填写一个项目日期，同时记录修改前后的外勤字段。
    async function applyWorkTask(task, city) {
      let record = applied.get(task.model);  // 某个表单被脚本修改前后的字段记录。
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

    // 记录多个表单的外勤和脚本修改记录，供操作失败时还原。
    function captureTaskStates(tasks) {
      return tasks.map(task => {
        const record = applied.get(task.model);  // 该表单已有的脚本修改记录。
        return { task, fields: snapshot(task.model), record: record && { ...record } };
      });
    }

    // 还原本次操作前的外勤，避免部分表单成功时页面状态不一致。
    function restoreTaskStates(states) {
      for (const state of states) {  // state 是一个表单操作前的外勤快照。
        const { task } = state;  // task 是需要还原的页面表单。
        const component = task.form.__vue__;  // 页面工时表单关联的 Vue 组件。
        if (!task.form.isConnected || !component || component.model !== task.model) continue;
        for (const item of state.fields) {  // item 是修改前的单个外勤字段记录。
          if (item.present) component.$set(task.model, item.key, item.value);
          else if (Object.prototype.hasOwnProperty.call(task.model, item.key)) component.$delete(task.model, item.key);
        }
        if (state.record) applied.set(task.model, state.record);
        else applied.delete(task.model);
      }
    }

    // 依次更新本行所有可填写星期，每天成功后沿用原有的即时记忆逻辑。
    async function updateAllDays(days, checked, updateDay, description) {
      if (running) {
        refreshProjectControls();
        return;
      }
      setBusy(true);
      let changed = 0;  // 本次已经成功更新的星期数量。
      try {
        for (const [index, day] of days.entries()) {  // index 是星期位置，day 是该星期控件及可用状态。
          if (!day.available || day.input.checked === checked) continue;
          const completed = await updateDay(index + 1, checked);  // 当前星期是否成功更新。
          if (!completed) {
            if (!disposed) showStatus('已完成 ' + changed + ' 天；' + status.textContent, true);
            return;
          }
          changed += 1;
        }
        showStatus(description + (checked ? '已全选可填写的星期。' : '已取消所有可填写星期。'));
      } catch (error) {
        if (!disposed) showStatus('已完成 ' + changed + ' 天；全选操作失败：' + error.message, true);
      } finally {
        setBusy(false);
        if (!disposed) refreshProjectControls();
      }
    }

    // 即时选中或取消 entry 项目的 day 星期，并在成功后保存安排；batch 表示全选操作正在调用。
    async function updateProjectDay(entry, day, checked, batch = false) {
      if (running && !batch) {
        refreshProjectControls();
        return false;
      }
      if (!batch) setBusy(true);
      try {
        const code = projectCode(entry.project);  // 页面提供的项目编号，用于识别项目。
        const entries = getProjectEntries(getWeekCard());  // 页面项目行、项目数据及显示编号组成的列表。
        const current = entries.find(candidate =>  // 按真实项目编号重新定位到的当前页面项目。
          candidate.project.matterType === 0 && String(candidate.project.matterCode) === code
        );
        if (!current || current.index !== entry.index || current.row !== entry.row) {
          showProjects();
          throw new Error('项目列表已变化，请重新选择星期。');
        }
        const inputs = weekCells(current.row)[day - 1].querySelectorAll('form.el-form > .fillInput');  // 当前项目当天可填写的表单内容。
        if (inputs.length !== 1) throw new Error('该日期没有唯一的可填写工时表单。');
        const form = inputs[0].parentElement;  // 当前项目某一天的页面工时表单。
        const model = getFormModel(form);  // 页面表单使用的 Vue 工时数据模型。
        const schedule = cloneSchedule(activeSchedule || savedSchedule || Array(7).fill(null));  // 当前七天的项目与请假安排。
        const rule = schedule[day - 1];  // 某一天的安排，可以是项目、请假或空。
        const projects = rule && rule.type === 'work' ? [...rule.projects] : [];  // 当前星期已选的项目编号。
        const hasLeave = !!rule && (rule.type === 'leave' || !!rule.leave);  // 当前星期是否同时选择请假。
        const name = (projectName(current.row) || '无项目名称') + ' ' + WEEKDAYS[day - 1];  // 用于提示的项目名称和星期。
        if (checked) {
          if (!projects.includes(current.index)) projects.push(current.index);
        } else {
          const index = projects.indexOf(current.index);  // 当前项目编号在已选项目数组中的位置。
          if (index !== -1) projects.splice(index, 1);
        }
        const tasks = dayWorkTasks(entries, projects, day, hasLeave);  // 当天剩余项目及其重新分配的工时。
        const removed = { entry: current, form, model, name, day };  // 取消选择时需要设置无外勤的项目表单。
        const states = captureTaskStates(checked ? tasks : [removed, ...tasks]);  // 本次操作前各项目的页面状态。
        try {
          showStatus('正在更新 ' + name);
          if (!checked) {
            await selectExternalType(form, model, '无', -1);
            applied.delete(model);
          }
          for (const task of tasks) {  // task 是需要重新分配工时的项目表单。
            await applyWorkTask(task, cityInput.value.trim() || '深圳');
          }
        } catch (error) {
          if (!disposed) restoreTaskStates(states);
          throw error;
        }
        assertMounted();
        schedule[day - 1] = projects.length
          ? hasLeave ? { type: 'work', projects, leave: true } : { type: 'work', projects }
          : hasLeave ? { type: 'leave' } : null;
        activeSchedule = schedule;
        refreshProjectControls();
        saveSchedule(schedule);
        showStatus(name + (checked ? ' 已填写并记住。' : ' 已取消并记住。'));
        return true;
      } catch (error) {
        refreshProjectControls();
        showStatus('更新星期失败：' + error.message, true);
        return false;
      } finally {
        if (!batch) setBusy(false);
      }
    }

    // 即时选中或取消 day 的请假；batch 表示由全选操作调用。
    async function updateLeaveDay(day, checked, batch = false) {
      if (running && !batch) {
        refreshProjectControls();
        return false;
      }
      if (!batch) setBusy(true);
      try {
        const entries = getProjectEntries(getWeekCard());  // 页面项目行、项目数据及显示编号组成的列表。
        const schedule = cloneSchedule(activeSchedule || savedSchedule || Array(7).fill(null));  // 当前七天的项目与请假安排。
        const rule = schedule[day - 1];  // 当前星期原有的项目和请假安排。
        const projects = rule && rule.type === 'work' ? [...rule.projects] : [];  // 当前星期已选的项目编号。
        const tasks = dayWorkTasks(entries, projects, day, checked);  // 请假状态改变后需要重新填写的项目。
        const leaveOnlyTasks = [];  // 没有项目时，需要把外勤设为无的当天表单。
        if (checked && !projects.length) {
          for (const entry of entries) {  // entry 是当前页面项目及其行信息。
            const inputs = weekCells(entry.row)[day - 1].querySelectorAll('form.el-form > .fillInput');  // 当前项目当天可填写的表单内容。
            if (!inputs.length) continue;
            if (inputs.length !== 1) throw new Error((projectName(entry.row) || '无项目名称') + '：有多个可填写工时表单。');
            const form = inputs[0].parentElement;  // 当前项目某一天的页面工时表单。
            const model = getFormModel(form);  // 页面表单使用的 Vue 工时数据模型。
            if (model.matterType === 0) leaveOnlyTasks.push({ entry, form, model, day });
          }
        }
        const states = captureTaskStates([...tasks, ...leaveOnlyTasks]);  // 请假调整前各项目的页面状态。
        try {
          for (const task of leaveOnlyTasks) {  // task 是需要设置无外勤的当天表单。
            showStatus('正在设置 ' + WEEKDAYS[day - 1] + ' 的请假外勤');
            await selectExternalType(task.form, task.model, '无', -1);
            applied.delete(task.model);
          }
          for (const task of tasks) {  // task 是需要重新分配工时的项目表单。
            showStatus('正在更新 ' + task.name + ' 的工时');
            await applyWorkTask(task, cityInput.value.trim() || '深圳');
          }
        } catch (error) {
          if (!disposed) restoreTaskStates(states);
          throw error;
        }
        assertMounted();
        schedule[day - 1] = projects.length
          ? checked ? { type: 'work', projects, leave: true } : { type: 'work', projects }
          : checked ? { type: 'leave' } : null;
        activeSchedule = schedule;
        refreshProjectControls();
        saveSchedule(schedule);
        showStatus(WEEKDAYS[day - 1] + (checked ? ' 已设为请假并记住。' : ' 已取消请假并记住。'));
        return true;
      } catch (error) {
        refreshProjectControls();
        showStatus('更新请假失败：' + error.message, true);
        return false;
      } finally {
        if (!batch) setBusy(false);
      }
    }

    // 根据七天安排收集表单，依次处理请假和项目外勤并返回结果。
    async function fill() {
      const card = getWeekCard();  // 当前工时周视图的页面元素。
      const city = cityInput.value.trim() || '深圳';  // 本次使用的 Base 城市，空值按深圳处理。
      syncProjectCity(city);
      const entries = getProjectEntries(card);  // 页面项目行、项目数据及显示编号组成的列表。
      const rows = entries.map(entry => entry.row);  // 按页面显示顺序排列的项目行。
      showProjects();

      if (!rows.length) throw new Error('当前周没有项目或事项，无法填写工时。');
      const schedule = buildSchedule(rows);  // 当前七天的项目与请假安排。
      const affectedDays = new Set([1, 2, 3, 4, 5, 6, 7]);  // 本次填写需要处理的星期编号。

      const tasks = [];  // 需要填写市内或市外的项目和日期。
      const leaveTasks = [];  // 需要把外勤类型设为无的请假日期。
      const errors = [];  // 执行过程中需要向用户展示的错误列表。
      const cellCache = new Map();  // 按项目编号缓存每一周的七个日期格。
      // 获取指定项目的一周日期格，并在本次填写中复用。
      function cellsFor(index) {
        if (!cellCache.has(index)) cellCache.set(index, weekCells(rows[index - 1]));
        return cellCache.get(index);
      }
      // 按星期收集项目表单和请假表单，记录页面中无法处理的项目。
      for (const day of affectedDays) {  // day 是需要处理的星期编号。
        const rule = schedule[day - 1];  // 某一天的安排，可以是项目、请假或空。
        if (!rule) continue;
        if (rule.type === 'leave') {
          rows.forEach((row, rowIndex) => {
            const index = rowIndex + 1;  // 当前项目在页面中的编号或数组位置。
            const name = (projectName(row) || '无项目名称') + ' ' + WEEKDAYS[day - 1];  // 用于提示的项目名称和星期。
            const cells = cellsFor(index);  // 当前项目一周七个日期的页面格子。
            const inputs = cells[day - 1].querySelectorAll('form.el-form > .fillInput');  // 当前项目当天可填写的表单内容。
            if (!inputs.length) return;
            if (inputs.length !== 1) {
              errors.push(name + '：有多个可填写工时表单。');
              return;
            }
            const form = inputs[0].parentElement;  // 当前项目某一天的页面工时表单。
            try {
              const model = getFormModel(form);  // 页面表单使用的 Vue 工时数据模型。
              if (model.matterType === 0) leaveTasks.push({ form, model, name, day });
            } catch (error) {
              errors.push(name + '：' + error.message);
            }
          });
          continue;
        }
        try {
          tasks.push(...dayWorkTasks(entries, rule.projects, day, !!rule.leave));
        } catch (error) {
          errors.push(error.message);
        }
      }

      // 清理不再安排的脚本填写，再依次处理请假和项目外勤。
      restoreRemovedTasks(new Set(tasks.map(task => task.model)), affectedDays);

      let leaveCount = 0;  // 成功设置为无外勤的请假表单数量。
      for (const task of leaveTasks) {  // task 是需要设置无外勤的请假表单。
        assertMounted();
        showStatus('正在设置 ' + task.name + ' 的请假外勤类型');
        try {
          await selectExternalType(task.form, task.model, '无', -1);
          leaveCount += 1;
        } catch (error) {
          errors.push(task.name + '：' + error.message);
        }
      }

      let filled = 0;  // 成功填写外勤的项目日期数量。
      for (const task of tasks) {  // task 是需要填写外勤的项目表单。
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
      refreshProjectControls();
      return { filled, leaveCount };
    }

    // 操作执行期间或城市编辑期间禁用相关控件，结束后恢复可填写日期。
    function setBusy(busy) {
      running = busy;
      const editingCity = !cityInput.readOnly;  // Base 城市是否正处于编辑状态。
      submitButton.disabled = busy || editingCity;
      cityInput.disabled = busy;
      cityEdit.disabled = busy;
      for (const control of projectControls) {  // control 是当前项目的控件集合。
        if (control.inside) control.inside.disabled = busy || editingCity;
        if (control.outside) control.outside.disabled = busy || editingCity;
        for (const day of control.days) day.input.disabled = busy || editingCity || !day.available;  // day 是当前项目的星期控件及可用状态。
        control.all.disabled = busy || editingCity || !control.days.some(day => day.available);
      }
      for (const day of leaveControls) day.input.disabled = busy || editingCity || !day.available;  // day 是请假星期控件及可用状态。
      if (leaveAll) leaveAll.disabled = busy || editingCity || !leaveControls.some(day => day.available);
    }

    // Base 城市或项目外勤类型变化后，更新已安排的项目日期。
    async function updateProjectSelections(projectIndex) {
      assertMounted();
      if (running) return;
      if (!activeSchedule) {
        showStatus(projectIndex === null ? 'Base地已修改，所有项目已重新判断。' : '已记住该项目的外勤类型。');
        return;
      }
      setBusy(true);
      try {
        const entries = getProjectEntries(getWeekCard());  // 页面项目行、项目数据及显示编号组成的列表。
        const city = cityInput.value.trim() || '深圳';  // 本次使用的 Base 城市，空值按深圳处理。
        const errors = [];  // 执行过程中需要向用户展示的错误列表。
        let updated = 0;  // 成功更新外勤类型的项目日期数量。
        for (let day = 1; day <= 7; day++) {  // day 是周一至周日对应的编号 1～7。
          assertMounted();
          const rule = activeSchedule[day - 1];  // 某一天的安排，可以是项目、请假或空。
          if (!rule || rule.type !== 'work') continue;
          const dayTasks = dayWorkTasks(entries, rule.projects, day, !!rule.leave);  // 当天各项目及其分配工时。
          for (const task of dayTasks) {  // task 是当前已安排项目的页面表单。
            assertMounted();
            if (projectIndex !== null && task.entry.index !== projectIndex) continue;
            if (task.entry.project.matterType !== 0 || !projectName(task.entry.row)) continue;
            try {
              showStatus('正在更新 ' + task.name + ' 的外勤类型');
              await applyWorkTask(task, city);
              updated += 1;
            } catch (error) {
              errors.push(task.name + '：' + error.message);
            }
          }
        }
        if (errors.length) {
          throw new Error('已更新 ' + updated + ' 项，以下日期未完成：\n' + errors.join('\n'));
        }
        showStatus(projectIndex === null
          ? 'Base地已修改，所有项目已重新判断并更新 ' + updated + ' 项。'
          : '已记住项目的外勤类型并更新 ' + updated + ' 项。');
      } catch (error) {
        showStatus(error.message, true);
      } finally {
        setBusy(false);
      }
    }

    // 监听页面组件的提交成功消息，成功后记忆城市和提交安排。
    function watchSubmitSuccess(component) {
      if (messageHooks.has(component)) return;
      const original = component.$message;  // 挂钩前的页面原始方法。
      if (typeof original !== 'function' || typeof original.success !== 'function') {
        throw new Error('无法监听页面的提交结果。');
      }
      const message = function (...args) { return original.apply(this, args); };  // 转发页面消息并监听提交成功的包装方法。
      Object.assign(message, original);
      // 提交成功才记忆 Base；提交后较新的星期勾选不能被旧结果覆盖。
      message.success = function (...args) {
        const result = original.success.apply(original, args);  // 页面原成功提示方法的返回结果。
        if (args[0] === '提交成功') {
          const submission = pendingSubmissions.get(component);  // 点击提交时暂存的城市和安排。
          pendingSubmissions.delete(component);
          if (submission) {
            try {
              const submitted = { city: submission.city, schedule: submission.schedule };  // 本次成功提交的城市和安排。
              localStorage.setItem(submissionKey, JSON.stringify(submitted));
              if (submission.schedule && localStorage.getItem(scheduleKey) === submission.scheduleAtSubmit) {
                saveSchedule(submission.schedule, submission.projectCodes);
              }
              savedSubmission = submitted;
              savedCity = submission.city;
              showStatus(submission.schedule ? '提交成功，已记住项目和请假安排。' : '提交成功，已记住 Base地。');
            } catch (error) {
              showStatus('提交成功，但保存安排失败：' + error.message, true);
            }
          }
          if (disposed && component.$message === message) component.$message = original;
        }
        return result;
      };
      component.$message = message;
      messageHooks.set(component, { message, original });
    }

    // 捕获页面提交按钮，保存当次提交时的城市和安排快照。
    function handlePageSubmitClick(event) {
      const button = event.target.closest('button.calendarFooterButton');  // 工时页面的提交按钮。
      if (!button) return;
      try {
        const card = getWeekCard();  // 当前工时周视图的页面元素。
        if (card.parentElement.querySelector('button.calendarFooterButton') !== button) return;
        const component = card.parentElement.__vue__;  // 当前页面元素关联的 Vue 组件。
        if (!component) throw new Error('找不到页面的提交组件。');
        watchSubmitSuccess(component);
        pendingSubmissions.set(component, {
          city: cityInput.value.trim() || '深圳',
          schedule: activeSchedule ? cloneSchedule(activeSchedule) : null,
          projectCodes: scheduleProjectCodes ? [...scheduleProjectCodes] : null,
          scheduleAtSubmit: localStorage.getItem(scheduleKey),
        });
      } catch (error) {
        showStatus('无法记忆本次提交：' + error.message, true);
      }
    }
    document.addEventListener('click', handlePageSubmitClick, true);

    // 触发工时页面原有的提交按钮。
    function submit() {
      const card = getWeekCard();  // 当前工时周视图的页面元素。
      const button = card.parentElement.querySelector('button.calendarFooterButton');  // 工时页面的提交按钮。
      if (!button || button.disabled) throw new Error('页面的提交按钮不可用。');
      button.click();
    }

    // 执行页面打开后的自动填写，或触发工时页面的提交。
    async function run(action) {
      if (running) return;
      setBusy(true);
      try {
        if (action === 'submit') {
          submit();
          showStatus('已触发页面提交，请查看页面的提交结果。');
        } else {
          const { filled, leaveCount } = await fill();  // filled 是完成的填写项数，leaveCount 是请假项数。
          const summary = '填写 ' + filled + ' 项' + (leaveCount ? '，' + leaveCount + ' 项请假日外勤为无' : '');  // 展示给用户的本次填写结果。
          if (scheduleWarning) showStatus(scheduleWarning, true);
          else showStatus('已自动' + summary + '。');
        }
      } catch (error) {
        showStatus(error.message, true);
      } finally {
        setBusy(false);
      }
    }

    // 停止等待页面加载的自动填写观察器。
    function cancelAutoFill() {
      if (autoObserver) {
        autoObserver.disconnect();
        autoObserver = null;
      }
    }

    // 点击“修改”解锁城市；点击“完成”后重新判断全部项目的外勤类型。
    cityInput.addEventListener('input', cancelAutoFill);
    cityInput.readOnly = true;
    cityEdit.addEventListener('click', () => {
      if (cityInput.readOnly) {
        cityInput.readOnly = false;
        cityEdit.textContent = '完成';
        setBusy(false);
        cityInput.focus();
        return;
      }
      cityInput.readOnly = true;
      cityEdit.textContent = '修改';
      setBusy(false);
      try {
        cityInput.value = cityInput.value.trim() || '深圳';
        if (syncProjectCity(cityInput.value)) {
          refreshProjectControls();
          updateProjectSelections(null);
        }
      } catch (error) {
        showStatus('更新 Base地失败：' + error.message, true);
      }
    });
    // 点击助手的提交按钮时，调用页面原有的提交功能。
    submitButton.addEventListener('click', () => {
      cancelAutoFill();
      run('submit');
    });

    // 等工时周视图加载完成后，根据已保存安排自动填写。
    function autoFillWhenReady() {
      const workHour = document.querySelector('.workHour');  // 工时页面的外层容器。
      const card = workHour && workHour.querySelector('.weekCard');  // 当前工时周视图的页面元素。
      if (!card || card.getClientRects().length === 0) return;
      if (Array.from(workHour.querySelectorAll('.el-loading-mask')).some(mask => mask.getClientRects().length)) return;
      cancelAutoFill();
      run('auto');
    }

    // 等待页面周视图加载，之后按已记忆的安排自动填写。
    autoObserver = new MutationObserver(autoFillWhenReady);
    autoObserver.observe(document.documentElement, {
      childList: true,
      attributes: true,
      attributeFilter: ['class', 'style'],
      subtree: true,
    });
    autoFillWhenReady();
    // 离开工时页时停止观察、移除事件并清理悬浮界面。
    return () => {
      disposed = true;
      cancelAutoFill();
      document.removeEventListener('click', handlePageSubmitClick, true);
      for (const [component, hook] of messageHooks) {  // component 是页面组件，hook 保存包装方法和原方法。
        if (!pendingSubmissions.has(component) && component.$message === hook.message) {
          component.$message = hook.original;
        }
      }
      host.remove();
    };
  }

  // 站点使用 history 路由；监听站内跳转，仅在工时页挂载助手。
  const targetPath = '/workTimeFill';  // 需要显示工时助手的站内路由。
  let unmountAssistant = null;  // 当前助手实例的卸载函数。

  // 在进入工时页时挂载助手，离开时卸载助手。
  function updateRoute() {
    if (location.pathname === targetPath) {
      if (!unmountAssistant) {
        try {
          unmountAssistant = mountAssistant();
        } catch (error) {
          const host = document.getElementById('tzcpa-worktime-helper');  // 承载助手界面的宿主元素。
          if (host) host.remove();
          console.error('工时助手加载失败：', error);
        }
      }
    } else if (unmountAssistant) {
      unmountAssistant();
      unmountAssistant = null;
    }
  }

  for (const method of ['pushState', 'replaceState']) {  // method 是需要监听的 history 路由方法。
    const original = history[method];  // 挂钩前的页面原始方法。
    history[method] = function (...args) {
      const result = original.apply(this, args);  // 页面原路由方法的返回结果。
      updateRoute();
      return result;
    };
  }
  window.addEventListener('popstate', updateRoute);
  updateRoute();
})();
