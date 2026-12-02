// Plot Cue (전개 지시)
// 채팅 입력창 옆 🎬 버튼으로 "다음 전개" 지시를 적어 두면,
// 채팅 기록에는 남기지 않고 AI에게 보내는 프롬프트에만 끼워 넣는다.

import { extension_settings } from '../../../extensions.js';
import {
    eventSource,
    event_types,
    saveSettingsDebounced,
    setExtensionPrompt,
    extension_prompt_types,
    extension_prompt_roles,
} from '../../../../script.js';

const ID = 'plot_cue';
const MOBILE_LAYOUT = '(max-width: 1000px), (pointer: coarse)';

const DEFAULT_WRAPPER = [
    '[전개 지시]',
    '아래는 사용자가 원하는 다음 전개다. 이번 응답에서 이 흐름이 드러나도록 이야기를 이어 간다.',
    '지시 문장을 그대로 옮겨 적지 말고, 인물의 행동·대사·묘사로 풀어낸다.',
    '',
    '{{cue}}',
].join('\n');

const DEFAULTS = {
    enabled: false,
    cue: '',
    once: false,
    depth: 1,
    role: 'system',
    wrapper: DEFAULT_WRAPPER,
};

function cfg() {
    if (!extension_settings[ID]) extension_settings[ID] = {};
    const s = extension_settings[ID];
    for (const [k, v] of Object.entries(DEFAULTS)) {
        if (s[k] === undefined) s[k] = v;
    }
    return s;
}

const ROLE = {
    system: extension_prompt_roles.SYSTEM,
    user: extension_prompt_roles.USER,
};

// 현재 설정을 실리태번 확장 프롬프트에 반영한다.
function sync() {
    const s = cfg();
    const text = s.cue.trim();
    const on = s.enabled && text.length > 0;
    const body = on ? (s.wrapper || DEFAULT_WRAPPER).split('{{cue}}').join(text) : '';
    const depth = Math.max(0, Math.min(100, Number(s.depth) || 0));
    setExtensionPrompt(ID, body, extension_prompt_types.IN_CHAT, depth, false, ROLE[s.role] ?? ROLE.system);
    $('#plot_cue_btn').toggleClass('plot-cue-on', on);
    $('#plot_cue_btn').attr('title', on ? '전개 지시: 켜짐' : '전개 지시');
}

function save() {
    saveSettingsDebounced();
    sync();
}

// ───────── 입력창 옆 버튼과 작은 창 ─────────

function buildPanel() {
    const s = cfg();
    const panel = $(`
        <div id="plot_cue_panel" class="plot-cue-panel">
            <div class="plot-cue-head">
                <span class="plot-cue-title"><i class="fa-solid fa-clapperboard"></i> 전개 지시</span>
                <label class="plot-cue-switch" title="켜고 끄기">
                    <input type="checkbox" id="plot_cue_enabled">
                    <span>켜기</span>
                </label>
            </div>
            <textarea id="plot_cue_text" class="text_pole" rows="4" aria-label="전개 지시"
                placeholder="예) 갑자기 비가 쏟아져서 둘이 같은 처마 밑으로 피한다"></textarea>
            <div class="plot-cue-foot">
                <label class="plot-cue-check" title="AI가 한 번 답하면 자동으로 꺼지고 내용이 지워져요">
                    <input type="checkbox" id="plot_cue_once">
                    <span>이번 한 번만</span>
                </label>
                <button type="button" id="plot_cue_clear" class="menu_button" title="내용 지우기">
                    <i class="fa-solid fa-eraser"></i>
                </button>
                <button type="button" class="menu_button plot-cue-close">닫기</button>
            </div>
        </div>`);

    panel.find('#plot_cue_enabled').prop('checked', s.enabled).on('change', function () {
        cfg().enabled = this.checked;
        save();
    });
    panel.find('#plot_cue_text').val(s.cue).on('input', function () {
        const c = cfg();
        c.cue = String($(this).val());
        if (c.cue.trim() && !c.enabled) {
            c.enabled = true;
            $('#plot_cue_enabled').prop('checked', true);
        }
        save();
    });
    panel.find('#plot_cue_once').prop('checked', s.once).on('change', function () {
        cfg().once = this.checked;
        save();
    });
    panel.find('#plot_cue_clear').on('click', () => {
        const c = cfg();
        c.cue = '';
        c.enabled = false;
        $('#plot_cue_text').val('');
        $('#plot_cue_enabled').prop('checked', false);
        save();
    });
    panel.find('.plot-cue-close').on('click', () => togglePanel(false));
    return panel;
}

function togglePanel(force) {
    const panel = $('#plot_cue_panel');
    if (!panel.length || panel.closest('dialog').length) return;
    const show = force ?? !panel.hasClass('plot-cue-open');
    if (show) {
        const composer = $('#send_form');
        const inline = composer.length && window.matchMedia(MOBILE_LAYOUT).matches;
        panel.appendTo(inline ? composer : document.body);
        if (!inline) {
            place(panel);
            setTimeout(() => panel.find('#plot_cue_text').trigger('focus'), 0);
        }
    }
    panel.toggleClass('plot-cue-open', show);
    $('#plot_cue_btn').attr('aria-expanded', String(show));
}

async function openSettingsPopup() {
    const panel = $('#plot_cue_panel');
    if (!panel.length || panel.closest('dialog').length) return;
    togglePanel(false);
    try {
        const { Popup, POPUP_TYPE } = SillyTavern.getContext();
        // 닫기 버튼에 포커스를 둬서 입력칸을 누르기 전에는 키보드를 띄우지 않는다.
        const popup = new Popup(panel, POPUP_TYPE.TEXT, '', {
            okButton: '닫기',
            cancelButton: false,
            allowVerticalScrolling: true,
        });
        await popup.show();
    } catch (error) {
        console.error('[Plot Cue] Could not open the editor', error);
        toastr.error('전개 지시 창을 열 수 없어요. 채팅 입력창 옆 🎬 버튼에서 편집할 수 있어요.');
    } finally {
        $('body').append(panel);
    }
}

// 입력창 바로 위에 붙도록 위치를 잡는다.
function place(panel) {
    const form = document.getElementById('form_sheld');
    if (!form) return;
    const r = form.getBoundingClientRect();
    // 버튼이 오른쪽에 있으니 창도 입력창 오른쪽 끝에 맞춘다.
    const w = Math.round(Math.min(420, r.width));
    panel.css({
        '--plot-cue-left': Math.round(r.right - w) + 'px',
        '--plot-cue-bottom': Math.round(window.innerHeight - r.top + 6) + 'px',
        '--plot-cue-width': w + 'px',
    });
}

function addButton() {
    if ($('#plot_cue_btn').length) return;
    const panel = buildPanel().appendTo('body');
    const btn = $('<button type="button" id="plot_cue_btn" class="fa-solid fa-clapperboard" title="전개 지시" aria-label="전개 지시" aria-controls="plot_cue_panel" aria-expanded="false"></button>');
    function openPanel(e) {
        e.stopPropagation();
        togglePanel();
    }
    btn.on('click', openPanel);
    // iOS에서 탭 후 click 이벤트가 생성되지 않아도 창을 연다.
    let touchStart;
    btn[0].addEventListener('touchstart', (event) => {
        touchStart = event.touches.length === 1 ? event.touches[0] : undefined;
    }, { passive: true });
    btn[0].addEventListener('touchend', (event) => {
        const start = touchStart;
        touchStart = undefined;
        if (!start || !event.cancelable || event.touches.length || event.changedTouches.length !== 1) return;
        const end = event.changedTouches[0];
        if (end.identifier !== start.identifier || Math.hypot(end.screenX - start.screenX, end.screenY - start.screenY) > 10) return;
        event.preventDefault();
        openPanel(event);
    }, { passive: false });
    // 전송 버튼 바로 왼쪽에 둔다. 없으면 오른쪽 버튼 줄 맨 앞.
    const send = $('#send_but');
    if (send.length) send.before(btn);
    else $('#rightSendForm').prepend(btn);
    $(window).on('resize', () => {
        if (panel.parent().is('body') && panel.hasClass('plot-cue-open')) place(panel);
    });

    // 바깥을 누르면 닫기
    $(document).on('mousedown', (e) => {
        if (panel.parent().is('body') && !$(e.target).closest('#plot_cue_panel, #plot_cue_btn').length) togglePanel(false);
    });
}

// ───────── 확장 설정 화면(확장 메뉴 안) ─────────

function addSettings() {
    const s = cfg();
    const box = $(`
        <div class="plot-cue-settings">
            <div class="inline-drawer">
                <div class="inline-drawer-toggle inline-drawer-header">
                    <b>Plot Cue (전개 지시)</b>
                    <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div>
                </div>
                <div class="inline-drawer-content">
                    <button type="button" id="plot_cue_edit" class="menu_button">전개 지시 편집</button>
                    <small>입력창 옆 🎬 버튼으로 적은 지시를, 아래 틀에 넣어 AI에게 보내요. <code>{{cue}}</code> 자리에 지시가 들어가요.</small>
                    <textarea id="plot_cue_wrapper" class="text_pole" rows="7"></textarea>
                    <div class="plot-cue-row">
                        <label for="plot_cue_depth">넣을 위치(깊이)</label>
                        <input id="plot_cue_depth" class="text_pole" type="number" min="0" max="100"
                            title="0 = 맨 끝, 1 = 마지막 메시지 바로 앞, 숫자가 클수록 더 앞쪽">
                    </div>
                    <div class="plot-cue-row">
                        <label for="plot_cue_role">보내는 역할</label>
                        <select id="plot_cue_role" class="text_pole">
                            <option value="system">시스템</option>
                            <option value="user">사용자</option>
                        </select>
                    </div>
                    <div class="menu_button" id="plot_cue_reset">
                        <i class="fa-solid fa-rotate-left"></i> 틀을 기본값으로
                    </div>
                </div>
            </div>
        </div>`);

    box.find('#plot_cue_wrapper').val(s.wrapper).on('input', function () {
        cfg().wrapper = String($(this).val());
        save();
    });
    box.find('#plot_cue_edit').on('click', openSettingsPopup);
    box.find('#plot_cue_depth').val(s.depth).on('input', function () {
        cfg().depth = Number($(this).val()) || 0;
        save();
    });
    box.find('#plot_cue_role').val(s.role).on('change', function () {
        cfg().role = String($(this).val());
        save();
    });
    box.find('#plot_cue_reset').on('click', () => {
        cfg().wrapper = DEFAULT_WRAPPER;
        $('#plot_cue_wrapper').val(DEFAULT_WRAPPER);
        save();
    });
    $('#extensions_settings2').append(box);
}

// ───────── 한 번만 쓰기 ─────────

function onReply() {
    const s = cfg();
    if (!s.once || !s.enabled) return;
    s.enabled = false;
    s.cue = '';
    $('#plot_cue_text').val('');
    $('#plot_cue_enabled').prop('checked', false);
    save();
}

jQuery(() => {
    cfg();
    addButton();
    addSettings();
    sync();
    eventSource.on(event_types.MESSAGE_RECEIVED, onReply);
});
