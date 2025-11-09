// ElemClip - Popup 脚本

let currentText = '';
let currentFormat = null; // 当前文本的格式
let textHistory = [];

// DOM 元素
const activateBtn = document.getElementById('activateBtn');
const clearHistoryBtn = document.getElementById('clearHistoryBtn');
const setShortcutBtn = document.getElementById('setShortcutBtn');
const textHistoryDiv = document.getElementById('textHistory');
const currentTextDiv = document.getElementById('currentText');
const copyCurrentBtn = document.getElementById('copyCurrentBtn');
const formatHtmlBtn = document.getElementById('formatHtmlBtn');
const editToggleBtn = document.getElementById('editToggleBtn');
const buttonGroup = document.getElementById('buttonGroup');
const expandBtn = document.getElementById('expandBtn');

// 初始化
document.addEventListener('DOMContentLoaded', () => {
    loadTextHistory();
    loadCopyFormat();
    setupEventListeners();
    listenForMessages();
});

// 设置事件监听器
function setupEventListeners() {
    // 激活选择模式
    activateBtn.addEventListener('click', () => {
        activateSelection();
    });
    
    // 清空历史
    clearHistoryBtn.addEventListener('click', () => {
        if (confirm('确定要清空所有历史记录吗？')) {
            clearHistory();
        }
    });
    
    // 复制当前文本
    copyCurrentBtn.addEventListener('click', () => {
        copyToClipboard(currentText);
    });
    
    // 格式化 HTML
    formatHtmlBtn.addEventListener('click', () => {
        formatAndCopyHtml(currentText);
    });
    
    // 编辑切换
    editToggleBtn.addEventListener('click', () => {
        toggleEditMode();
    });
    
    // 监听文本区域内容变化
    currentTextDiv.addEventListener('input', () => {
        currentText = currentTextDiv.value;
    });
    
    // 放大按钮（模态框现在在网页中显示）
    expandBtn.addEventListener('click', () => {
        openModal();
    });
    
    // 设置快捷键
    setShortcutBtn.addEventListener('click', () => {
        chrome.tabs.create({ url: 'chrome://extensions/shortcuts' });
    });
    
    // 复制格式选项
    const formatText = document.getElementById('formatText');
    const formatHtml = document.getElementById('formatHtml');
    const formatMarkdown = document.getElementById('formatMarkdown');
    
    formatText.addEventListener('change', () => {
        if (formatText.checked) {
            saveCopyFormat('text');
        }
    });
    
    formatHtml.addEventListener('change', () => {
        if (formatHtml.checked) {
            saveCopyFormat('html');
        }
    });
    
    formatMarkdown.addEventListener('change', () => {
        if (formatMarkdown.checked) {
            saveCopyFormat('markdown');
        }
    });
    
    // 监听格式变化，更新格式化按钮显示
    formatText.addEventListener('change', updateFormatButtonVisibility);
    formatHtml.addEventListener('change', updateFormatButtonVisibility);
    formatMarkdown.addEventListener('change', updateFormatButtonVisibility);
}

// 激活选择模式
function activateSelection() {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const tab = tabs[0];
        if (!tab || !tab.url) {
            alert('无法获取当前标签页信息');
            return;
        }
        
        // 检查是否是有效的网页
        if (!tab.url.startsWith('http://') && !tab.url.startsWith('https://')) {
            alert('请在网页上使用此功能（http:// 或 https://）');
            return;
        }
        
        // 先尝试直接发送消息（content script 可能已经注入）
        chrome.tabs.sendMessage(tab.id, { action: 'ENABLE_SELECTION' }, (response) => {
            if (chrome.runtime.lastError) {
                // 如果失败，说明 content script 还没注入，需要动态注入
                console.log('Content script 未注入，正在动态注入...');
                chrome.scripting.executeScript({
                    target: { tabId: tab.id },
                    files: ['content.js']
                }, () => {
                    if (chrome.runtime.lastError) {
                        console.error('注入失败:', chrome.runtime.lastError);
                        alert('无法注入内容脚本。\n\n请尝试：\n1. 刷新页面后重试\n2. 检查扩展是否已启用\n3. 查看控制台错误信息');
                        return;
                    }
                    
                    // 注入完成后，等待一下再发送消息
                    setTimeout(() => {
                        chrome.tabs.sendMessage(tab.id, { action: 'ENABLE_SELECTION' }, (response) => {
                            if (chrome.runtime.lastError) {
                                console.error('发送消息失败:', chrome.runtime.lastError);
                                alert('无法激活选择模式。\n\n请尝试：\n1. 刷新页面后重试\n2. 检查扩展是否已启用\n3. 查看控制台错误信息');
                            } else {
                                // 关闭 popup
                                window.close();
                            }
                        });
                    }, 200);
                });
            } else {
                // 消息发送成功，关闭 popup
                window.close();
            }
        });
    });
}

// 加载文本历史
function loadTextHistory() {
    chrome.runtime.sendMessage({ action: 'GET_TEXT_HISTORY' }, (response) => {
        if (response && response.history) {
            textHistory = response.history;
            renderTextHistory();
        }
    });
}

// 清空历史
function clearHistory() {
    chrome.runtime.sendMessage({ action: 'CLEAR_TEXT_HISTORY' }, (response) => {
        if (response && response.success) {
            textHistory = [];
            renderTextHistory();
        }
    });
}

// 渲染文本历史
function renderTextHistory() {
    if (textHistory.length === 0) {
        textHistoryDiv.innerHTML = '<div class="empty-state">暂无提取记录</div>';
        return;
    }
    
    // 读取复制图标 SVG
    const copyIconSvg = `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" class="copy-icon-svg">
  <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 17.25v3.375c0 .621-.504 1.125-1.125 1.125h-9.75a1.125 1.125 0 0 1-1.125-1.125V7.875c0-.621.504-1.125 1.125-1.125H6.75a9.06 9.06 0 0 1 1.5.124m7.5 10.376h3.375c.621 0 1.125-.504 1.125-1.125V11.25c0-4.46-3.243-8.161-7.5-8.876a9.06 9.06 0 0 0-1.5-.124H9.375c-.621 0-1.125.504-1.125 1.125v3.5m7.5 10.375H9.375a1.125 1.125 0 0 1-1.125-1.125v-9.25m12 6.625v-1.875a3.375 3.375 0 0 0-3.375-3.375h-1.5a1.125 1.125 0 0 1-1.125-1.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H9.75" />
</svg>`;
    
    textHistoryDiv.innerHTML = textHistory.map((item, index) => {
        const time = formatTime(item.timestamp);
        const url = new URL(item.url);
        const domain = url.hostname;
        const preview = item.text.length > 100 
            ? item.text.substring(0, 100) + '...' 
            : item.text;
        
        return `
            <div class="text-history-item" data-index="${index}">
                <div class="text-history-item-header">
                    <span class="text-history-item-url">${domain}</span>
                    <span class="text-history-item-time">${time}</span>
                </div>
                <div class="text-history-item-content">
                    <div class="text-history-item-text">${escapeHtml(preview)}</div>
                    <button class="text-history-copy-btn" data-index="${index}" title="复制">
                        ${copyIconSvg}
                    </button>
                </div>
            </div>
        `;
    }).join('');
    
    // 添加点击事件（只显示文本，不复制）
    textHistoryDiv.querySelectorAll('.text-history-item').forEach((item, index) => {
        item.addEventListener('click', (e) => {
            // 如果点击的是复制按钮，不触发显示文本
            if (e.target.closest('.text-history-copy-btn')) {
                return;
            }
            const historyItem = textHistory[index];
            displayCurrentText(historyItem.text, historyItem.format);
        });
    });
    
    // 添加复制按钮点击事件
    textHistoryDiv.querySelectorAll('.text-history-copy-btn').forEach((btn) => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation(); // 阻止事件冒泡
            const index = parseInt(btn.getAttribute('data-index'));
            const historyItem = textHistory[index];
            copyToClipboard(historyItem.text);
        });
    });
}

// 显示当前文本
function displayCurrentText(text, format = null) {
    currentText = text;
    currentFormat = format; // 保存格式信息
    if (text) {
        currentTextDiv.value = text;
        currentTextDiv.classList.remove('empty-state');
        currentTextDiv.readOnly = true; // 默认只读
        buttonGroup.style.display = 'flex';
        expandBtn.style.display = 'flex'; // 显示放大按钮
        
        // 根据格式显示/隐藏格式化按钮和编辑按钮
        updateFormatButtonVisibility(format);
        updateEditButtonVisibility(format);
    } else {
        currentTextDiv.value = '';
        currentTextDiv.placeholder = '点击"激活选择模式"后选择页面元素';
        currentTextDiv.readOnly = true;
        buttonGroup.style.display = 'none';
        expandBtn.style.display = 'none'; // 隐藏放大按钮
        currentFormat = null;
    }
}

// 更新编辑按钮的显示状态
function updateEditButtonVisibility(format = null) {
    // 所有格式都可以编辑，只要有文本就显示编辑按钮
    editToggleBtn.style.display = currentText ? 'inline-block' : 'none';
}

// 切换编辑模式
function toggleEditMode() {
    const isReadOnly = currentTextDiv.readOnly;
    
    if (isReadOnly) {
        // 切换到编辑模式
        currentTextDiv.readOnly = false;
        editToggleBtn.textContent = '完成';
        editToggleBtn.classList.add('btn-save');
        editToggleBtn.classList.remove('btn-edit');
        // 聚焦到文本区域
        currentTextDiv.focus();
        // 移动光标到末尾
        currentTextDiv.setSelectionRange(currentTextDiv.value.length, currentTextDiv.value.length);
    } else {
        // 切换到只读模式
        currentTextDiv.readOnly = true;
        editToggleBtn.textContent = '编辑';
        editToggleBtn.classList.remove('btn-save');
        editToggleBtn.classList.add('btn-edit');
        // 更新当前文本
        currentText = currentTextDiv.value;
    }
}

// 更新格式化按钮的显示状态
function updateFormatButtonVisibility(format = null) {
    // 如果没有传入格式，从存储中获取
    if (!format) {
        chrome.storage.sync.get(['copyFormat'], (result) => {
            const currentFormat = result.copyFormat || 'text';
            formatHtmlBtn.style.display = currentFormat === 'html' ? 'inline-block' : 'none';
        });
    } else {
        formatHtmlBtn.style.display = format === 'html' ? 'inline-block' : 'none';
    }
}

// 格式化并复制 HTML
function formatAndCopyHtml(html) {
    if (!html) return;
    
    // 检查 html_beautify 是否可用
    if (typeof html_beautify === 'undefined' && typeof window.html_beautify === 'undefined') {
        showToast('HTML 格式化库未加载');
        return;
    }
    
    try {
        const beautify = window.html_beautify || html_beautify;
        
        // 格式化 HTML
        const formatted = beautify(html, {
            indent_size: 2,
            indent_char: ' ',
            max_preserve_newlines: 2,
            preserve_newlines: true,
            keep_array_indentation: false,
            break_chained_methods: false,
            indent_scripts: 'normal',
            brace_style: 'collapse',
            space_before_conditional: true,
            unescape_strings: false,
            wrap_line_length: 0,
            wrap_attributes: 'auto',
            wrap_attributes_indent_size: 2,
            end_with_newline: true
        });
        
        // 更新当前文本为格式化后的内容
        currentText = formatted;
        displayCurrentText(formatted, 'html');
        
        // 复制到剪贴板
        copyToClipboard(formatted);
        showToast('格式化后的 HTML 已复制到剪贴板');
    } catch (error) {
        console.error('格式化 HTML 失败:', error);
        showToast('格式化失败: ' + error.message);
    }
}

// 监听消息
function listenForMessages() {
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
        if (message.action === 'TEXT_HISTORY_UPDATED') {
            textHistory = message.history || [];
            renderTextHistory();
            displayCurrentText(message.text);
            sendResponse({ success: true });
        } else if (message.action === 'MODAL_CLOSED' || message.action === 'MODAL_TEXT_CHANGED') {
            // 监听来自 content script 的模态框消息
            if (message.text !== undefined) {
                currentText = message.text;
                currentTextDiv.value = message.text;
            }
            sendResponse({ success: true });
        }
        return true;
    });
}

// 复制到剪贴板
function copyToClipboard(text) {
    navigator.clipboard.writeText(text).then(() => {
        showToast('已复制到剪贴板');
    }).catch(err => {
        console.error('复制失败:', err);
        showToast('复制失败');
    });
}

// 显示提示
function showToast(message) {
    const toast = document.createElement('div');
    toast.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        background: #4CAF50;
        color: white;
        padding: 12px 24px;
        border-radius: 6px;
        box-shadow: 0 4px 12px rgba(0,0,0,0.15);
        z-index: 10000;
        font-size: 14px;
    `;
    toast.textContent = message;
    document.body.appendChild(toast);
    
    setTimeout(() => {
        toast.remove();
    }, 2000);
}

// 打开模态框
function openModal() {
    if (!currentText) {
        showToast('暂无内容可预览');
        return;
    }
    
    // 发送消息到 content script 打开模态框
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const tab = tabs[0];
        if (!tab || !tab.url) {
            showToast('无法获取当前标签页信息');
            return;
        }
        
        // 检查是否是有效的网页
        if (!tab.url.startsWith('http://') && !tab.url.startsWith('https://')) {
            showToast('请在网页上使用此功能（http:// 或 https://）');
            return;
        }
        
        // 发送消息到 content script
        chrome.tabs.sendMessage(tab.id, {
            action: 'OPEN_MODAL',
            text: currentText,
            format: currentFormat // 传递格式信息
        }, (response) => {
            if (chrome.runtime.lastError) {
                // 如果 content script 未注入，尝试注入
                chrome.scripting.executeScript({
                    target: { tabId: tab.id },
                    files: ['content.js']
                }, () => {
                    if (chrome.runtime.lastError) {
                        showToast('无法打开模态框，请刷新页面后重试');
                        return;
                    }
                    
                    // 同时注入 CSS
                    chrome.scripting.insertCSS({
                        target: { tabId: tab.id },
                        files: ['content.css']
                    }, () => {
                        // 等待注入完成后发送消息
                        setTimeout(() => {
                        chrome.tabs.sendMessage(tab.id, {
                            action: 'OPEN_MODAL',
                            text: currentText,
                            format: currentFormat // 传递格式信息
                        }, (response) => {
                                if (chrome.runtime.lastError) {
                                    showToast('无法打开模态框');
                                }
                            });
                        }, 200);
                    });
                });
            }
        });
    });
}

// 关闭模态框（现在模态框在网页中，不需要在 popup 中关闭）
function closeModal() {
    // 模态框现在在网页中，不需要在这里关闭
}

// 格式化时间
function formatTime(timestamp) {
    const date = new Date(timestamp);
    const now = new Date();
    const diff = now - date;
    
    if (diff < 60000) { // 1分钟内
        return '刚刚';
    } else if (diff < 3600000) { // 1小时内
        return `${Math.floor(diff / 60000)}分钟前`;
    } else if (diff < 86400000) { // 24小时内
        return `${Math.floor(diff / 3600000)}小时前`;
    } else {
        return date.toLocaleDateString('zh-CN');
    }
}

// HTML 转义
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// 加载复制格式设置
function loadCopyFormat() {
    chrome.storage.sync.get(['copyFormat'], (result) => {
        const format = result.copyFormat || 'text';
        if (format === 'html') {
            document.getElementById('formatHtml').checked = true;
        } else if (format === 'markdown') {
            document.getElementById('formatMarkdown').checked = true;
        } else {
            document.getElementById('formatText').checked = true;
        }
    });
}

// 保存复制格式设置
function saveCopyFormat(format) {
    chrome.storage.sync.set({ copyFormat: format }, () => {
        console.log('复制格式已保存:', format);
    });
}

