// ElemClip - 内容脚本
// 实现元素选择和文本提取功能

// 防止重复注入
if (window.elemclipLoaded) {
    console.log('ElemClip: Content script already loaded');
} else {
    window.elemclipLoaded = true;

let overlay = null; // 高亮覆盖层
let panel = null;   // 操作面板
let selectedElement = null; // 当前选中的元素（用于单选模式）
let selectedElements = []; // 多选模式下的选中元素数组
let overlayContainer = null; // 高亮层容器（用于多选）
let modalOverlay = null; // 模态框遮罩层
let currentModalFormat = null; // 当前模态框的格式
let modalWordWrap = true; // 模态框自动换行状态，默认开启

// 构建 CSS 选择器路径
function buildSelectorPath(element) {
    const path = [];
    let current = element;
    
    // 从目标元素向上遍历到 body
    while (current && current.nodeType === Node.ELEMENT_NODE && current !== document.body) {
        let tagName = current.nodeName.toLowerCase();
        let index = 1;
        
        // 计算同类型兄弟元素的索引（用于 nth-of-type）
        let sibling = current.previousElementSibling;
        while (sibling) {
            if (sibling.nodeName.toLowerCase() === tagName) {
                index++;
            }
            sibling = sibling.previousElementSibling;
        }
        
        // 如果有多个同类型元素，添加 nth-of-type 选择器
        if (index > 1) {
            tagName += `:nth-of-type(${index})`;
        }
        
        path.unshift(tagName);
        current = current.parentNode;
    }
    
    return path.join(' > ');
}

// 创建单个元素的高亮层
function createElementOverlay(element, index = -1) {
    const rect = element.getBoundingClientRect();
    const overlayDiv = document.createElement('div');
    overlayDiv.className = 'elemclip-element-overlay';
    overlayDiv.style.cssText = `
        position: fixed;
        background-color: rgba(33, 150, 243, 0.3);
        border: 2px dashed #2196F3;
        pointer-events: none;
        z-index: 999999998;
        box-sizing: border-box;
        transition: all 0.1s ease;
        left: ${rect.left}px;
        top: ${rect.top}px;
        width: ${rect.width}px;
        height: ${rect.height}px;
    `;
    
    // 如果是多选模式，显示序号
    if (index >= 0) {
        const label = document.createElement('div');
        label.style.cssText = `
            position: absolute;
            top: -20px;
            left: 0;
            background: #2196F3;
            color: white;
            padding: 2px 6px;
            border-radius: 4px;
            font-size: 11px;
            font-weight: bold;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        `;
        label.textContent = `${index + 1}`;
        overlayDiv.appendChild(label);
    }
    
    return overlayDiv;
}

// 更新所有选中元素的高亮显示
function updateSelectedOverlays() {
    if (!overlayContainer) return;
    
    // 清空现有高亮层
    overlayContainer.innerHTML = '';
    
    // 为每个选中的元素创建高亮层
    selectedElements.forEach((element, index) => {
        const overlayDiv = createElementOverlay(element, index);
        overlayContainer.appendChild(overlayDiv);
    });
}

// 鼠标悬停时高亮元素
function highlightElement(event) {
    if (!overlay && !overlayContainer) return;
    
    const target = event.target;
    if (!target || target === overlay || target === panel || target === overlayContainer) return;
    
    // 检查是否是 overlayContainer 的子元素
    if (overlayContainer && overlayContainer.contains(target)) return;
    
    // 构建选择器路径
    const selector = buildSelectorPath(target);
    const element = document.querySelector(selector);
    
    if (!element) return;
    
    // 获取元素位置和尺寸（相对于视口）
    const rect = element.getBoundingClientRect();
    
    // 更新当前悬停的元素（用于预览）
    selectedElement = element;
    
    // 如果是多选模式，更新所有选中元素的高亮
    if (selectedElements.length > 0) {
        updateSelectedOverlays();
        // 同时显示当前悬停的元素（半透明）
        if (overlay) {
            overlay.style.left = `${rect.left}px`;
            overlay.style.top = `${rect.top}px`;
            overlay.style.width = `${rect.width}px`;
            overlay.style.height = `${rect.height}px`;
            overlay.style.opacity = '0.5';
        }
    } else {
        // 单选模式，只显示当前悬停的元素
        if (overlay) {
            overlay.style.left = `${rect.left}px`;
            overlay.style.top = `${rect.top}px`;
            overlay.style.width = `${rect.width}px`;
            overlay.style.height = `${rect.height}px`;
            overlay.style.opacity = '1';
        }
    }
}

// 点击元素时提取文本
async function extractText(event) {
    event.preventDefault();
    event.stopPropagation();
    
    const target = event.target;
    // 检查是否是 overlayContainer 的子元素
    if (overlayContainer && overlayContainer.contains(target)) return;
    if (target === overlay || target === panel || target === overlayContainer) return;
    
    if (!selectedElement) return;
    
    // 检查是否按住 Ctrl 键（多选模式）
    const isMultiSelect = event.ctrlKey || event.metaKey;
    
    if (isMultiSelect) {
        // 多选模式：添加或移除元素
        const elementIndex = selectedElements.findIndex(el => el === selectedElement);
        
        if (elementIndex >= 0) {
            // 如果元素已选中，则移除
            selectedElements.splice(elementIndex, 1);
            showNotification(`已取消选择（已选 ${selectedElements.length} 个）`, 'info');
        } else {
            // 如果元素未选中，则添加
            selectedElements.push(selectedElement);
            showNotification(`已选择 ${selectedElements.length} 个元素`, 'info');
        }
        
        // 更新高亮显示
        updateSelectedOverlays();
        updatePanel();
        
        // 不清空 selectedElement，保持悬停预览
        return;
    } else {
        // 单选模式：直接提取并退出
        // 如果有多选元素，使用多选元素；否则使用当前元素
        const elementsToExtract = selectedElements.length > 0 ? selectedElements : [selectedElement];
        
        // 获取复制格式设置
        const result = await chrome.storage.sync.get(['copyFormat']);
        const copyFormat = result.copyFormat || 'text';
        
        let content = '';
        let notificationText = '';
        
        // 按顺序拼接所有选中元素的内容
        const contents = elementsToExtract.map(element => {
            if (copyFormat === 'html') {
                return element.outerHTML;
            } else if (copyFormat === 'markdown') {
                return htmlToMarkdown(element);
            } else {
                return extractElementText(element);
            }
        });
        
        // 根据格式决定拼接方式
        if (copyFormat === 'html') {
            content = contents.join('\n');
            notificationText = elementsToExtract.length > 1 
                ? `${elementsToExtract.length} 个元素的HTML结构已复制到剪贴板！`
                : 'HTML结构已复制到剪贴板！';
        } else if (copyFormat === 'markdown') {
            content = contents.join('\n\n');
            notificationText = elementsToExtract.length > 1 
                ? `${elementsToExtract.length} 个元素的Markdown格式已复制到剪贴板！`
                : 'Markdown格式已复制到剪贴板！';
        } else {
            content = contents.join('\n');
            notificationText = elementsToExtract.length > 1 
                ? `${elementsToExtract.length} 个元素的文本已复制到剪贴板！`
                : '文本已复制到剪贴板！';
        }
        
        // 发送消息到 background script
        chrome.runtime.sendMessage({
            action: 'TEXT_EXTRACTED',
            text: content,
            url: window.location.href,
            format: copyFormat
        });
        
        // 复制到剪贴板
        copyToClipboard(content).then(() => {
            showNotification(notificationText, 'success');
        }).catch(err => {
            showNotification('复制失败: ' + err.message, 'error');
        });
        
        // 退出选择模式
        disableSelection();
    }
}

// 提取元素的文本内容
function extractElementText(element) {
    if (!element) return '';
    
    // 获取所有文本节点内容，保留原始格式
    const text = element.innerText || element.textContent || '';
    
    // 直接返回原始文本，不做任何格式处理
    return text;
}

// 复制文本到剪贴板（兼容 HTTP 和 HTTPS）
function copyToClipboard(text) {
    return new Promise((resolve, reject) => {
        // 首先尝试使用 Clipboard API（适用于 HTTPS 和扩展上下文）
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(() => {
                resolve();
            }).catch(() => {
                // 如果 Clipboard API 失败，使用降级方案
                fallbackCopyToClipboard(text, resolve, reject);
            });
        } else {
            // 如果不支持 Clipboard API，直接使用降级方案
            fallbackCopyToClipboard(text, resolve, reject);
        }
    });
}

// 降级复制方案：使用 document.execCommand
function fallbackCopyToClipboard(text, resolve, reject) {
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.style.position = 'fixed';
    textArea.style.left = '-999999px';
    textArea.style.top = '-999999px';
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    
    try {
        const successful = document.execCommand('copy');
        document.body.removeChild(textArea);
        if (successful) {
            resolve();
        } else {
            reject(new Error('execCommand 复制失败'));
        }
    } catch (err) {
        document.body.removeChild(textArea);
        reject(err);
    }
}

// HTML转Markdown - 使用 turndown 库
function htmlToMarkdown(element) {
    if (!element) return '';

    // 获取 TurndownService（Content Script 环境中直接从 window 访问）
    const TurndownServiceClass = window.TurndownService;

    if (!TurndownServiceClass) {
        console.error('TurndownService is not available. Make sure turndown.js is loaded.');
        return element.outerHTML; // 如果库未加载，返回HTML
    }
    
    try {
        // 创建 turndown 实例（每次调用都创建新实例，确保配置正确）
        const turndownService = new TurndownServiceClass({
            headingStyle: 'atx', // 使用 # 格式的标题
            codeBlockStyle: 'fenced', // 使用 ``` 格式的代码块
            bulletListMarker: '-', // 无序列表使用 -
            emDelimiter: '*', // 斜体使用 *
            strongDelimiter: '**', // 粗体使用 **
            linkStyle: 'inlined', // 链接使用内联格式
            linkReferenceStyle: 'full' // 链接引用使用完整格式
        });
        
        // 使用 turndown 方法将 HTML 转换为 Markdown
        const markdown = turndownService.turndown(element.outerHTML);
        
        return markdown;
    } catch (error) {
        console.error('Error converting HTML to Markdown:', error);
        return element.outerHTML; // 出错时返回HTML
    }
}

// 显示通知
function showNotification(message, type = 'info') {
    const notification = document.createElement('div');
    notification.id = 'elemclip-notification';
    notification.style.cssText = `
        position: fixed;
        top: 20px;
        right: 20px;
        background: ${type === 'success' ? '#4CAF50' : type === 'error' ? '#f44336' : '#2196F3'};
        color: white;
        padding: 12px 24px;
        border-radius: 8px;
        box-shadow: 0 4px 12px rgba(0,0,0,0.15);
        z-index: 999999999;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        font-size: 14px;
        max-width: 300px;
        animation: slideIn 0.3s ease-out;
    `;
    notification.textContent = message;
    
    // 添加动画样式
    if (!document.getElementById('elemclip-notification-style')) {
        const style = document.createElement('style');
        style.id = 'elemclip-notification-style';
        style.textContent = `
            @keyframes slideIn {
                from {
                    transform: translateX(100%);
                    opacity: 0;
                }
                to {
                    transform: translateX(0);
                    opacity: 1;
                }
            }
        `;
        document.head.appendChild(style);
    }
    
    document.body.appendChild(notification);
    
    // 3秒后自动移除
    setTimeout(() => {
        notification.style.animation = 'slideIn 0.3s ease-out reverse';
        setTimeout(() => {
            notification.remove();
        }, 300);
    }, 1000);
}

// 创建高亮覆盖层
function createOverlay() {
    if (overlay) return;
    
    // 创建单选模式的高亮层
    overlay = document.createElement('div');
    overlay.id = 'elemclip-overlay';
    overlay.style.cssText = `
        position: fixed;
        background-color: rgba(33, 150, 243, 0.3);
        border: 2px dashed #2196F3;
        pointer-events: none;
        z-index: 999999998;
        box-sizing: border-box;
        transition: all 0.1s ease;
    `;
    
    document.body.appendChild(overlay);
    
    // 创建多选模式的高亮层容器
    if (!overlayContainer) {
        overlayContainer = document.createElement('div');
        overlayContainer.id = 'elemclip-overlay-container';
        overlayContainer.style.cssText = `
            position: fixed;
            pointer-events: none;
            z-index: 999999997;
            top: 0;
            left: 0;
            width: 100%;
            height: 100%;
        `;
        document.body.appendChild(overlayContainer);
    }
}

// 更新操作面板显示
function updatePanel() {
    if (!panel) return;
    
    const selectedCount = selectedElements.length;
    const countDisplay = selectedCount > 0 
        ? `<div style="margin-bottom: 8px; padding: 8px; background: #E3F2FD; border-radius: 4px; color: #1976D2; font-weight: 600; text-align: center;">
            已选择 ${selectedCount} 个元素
           </div>`
        : '';
    
    panel.innerHTML = `
        <div style="margin-bottom: 12px; font-weight: 600; color: #2196F3;">📝 ElemClip</div>
        ${countDisplay}
        <div style="margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center;">
            <span>取消</span>
            <span style="background: #333; color: white; padding: 4px 8px; border-radius: 4px; font-weight: 600;">Esc</span>
        </div>
        <div style="margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center;">
            <span>选择父元素</span>
            <span style="background: #333; color: white; padding: 4px 8px; border-radius: 4px; font-weight: 600;">Shift</span>
        </div>
        <div style="margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center;">
            <span>多选元素</span>
            <span style="background: #333; color: white; padding: 4px 8px; border-radius: 4px; font-weight: 600;">Ctrl + 点击</span>
        </div>
        <div style="display: flex; justify-content: space-between; align-items: center;">
            <span>点击元素提取文本</span>
        </div>
    `;
}

// 创建操作面板
function createPanel() {
    if (panel) return;
    
    panel = document.createElement('div');
    panel.id = 'elemclip-panel';
    panel.style.cssText = `
        position: fixed;
        bottom: 20px;
        right: 20px;
        background: rgba(255, 255, 255, 0.95);
        backdrop-filter: blur(10px);
        border: 1px solid #2196F3;
        border-radius: 8px;
        padding: 16px;
        box-shadow: 0 4px 12px rgba(0,0,0,0.15);
        z-index: 999999999;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        font-size: 12px;
        color: #333;
        min-width: 200px;
    `;
    
    updatePanel();
    
    document.body.appendChild(panel);
}

// 启用选择模式
function enableSelection() {
    // 清空多选状态
    selectedElements = [];
    
    // 创建覆盖层和面板
    createOverlay();
    createPanel();
    
    // 绑定事件监听器（使用捕获阶段确保优先级）
    document.body.addEventListener('mouseover', highlightElement, true);
    document.body.addEventListener('click', extractText, true);
    
    // 监听滚动事件，更新高亮层位置
    const handleScroll = () => {
        // 更新单选模式的高亮层
        if (selectedElement && overlay) {
            const rect = selectedElement.getBoundingClientRect();
            overlay.style.left = `${rect.left}px`;
            overlay.style.top = `${rect.top}px`;
            overlay.style.width = `${rect.width}px`;
            overlay.style.height = `${rect.height}px`;
        }
        
        // 更新多选模式的高亮层
        if (selectedElements.length > 0) {
            updateSelectedOverlays();
        }
    };
    
    // 监听滚动和窗口大小变化
    window.addEventListener('scroll', handleScroll, true);
    window.addEventListener('resize', handleScroll);
    
    // 键盘事件处理
    const handleKeyDown = (event) => {
        if (event.key === 'Escape') {
            // Esc 键：退出选择模式
            disableSelection();
            document.removeEventListener('keydown', handleKeyDown);
            window.removeEventListener('scroll', handleScroll, true);
            window.removeEventListener('resize', handleScroll);
        } else if (event.key === 'Shift' && selectedElement && selectedElement.parentElement) {
            // Shift 键：选择父元素
            event.preventDefault();
            selectedElement = selectedElement.parentElement;
            
            // 更新高亮显示
            if (selectedElements.length > 0) {
                // 多选模式：更新所有高亮层
                updateSelectedOverlays();
            } else {
                // 单选模式：更新单个高亮层
                if (overlay) {
                    const rect = selectedElement.getBoundingClientRect();
                    overlay.style.left = `${rect.left}px`;
                    overlay.style.top = `${rect.top}px`;
                    overlay.style.width = `${rect.width}px`;
                    overlay.style.height = `${rect.height}px`;
                }
            }
        }
    };
    
    document.addEventListener('keydown', handleKeyDown);
    
    // 保存清理函数，以便在禁用时移除监听器
    enableSelection._cleanup = () => {
        window.removeEventListener('scroll', handleScroll, true);
        window.removeEventListener('resize', handleScroll);
    };
    
    // 显示提示
    showNotification('文本提取模式已激活，点击元素即可提取文本（Ctrl+点击可多选）', 'info');
}

// 禁用选择模式
function disableSelection() {
    // 移除事件监听器
    document.body.removeEventListener('mouseover', highlightElement, true);
    document.body.removeEventListener('click', extractText, true);
    
    // 清理滚动和窗口大小监听器
    if (enableSelection._cleanup) {
        enableSelection._cleanup();
        enableSelection._cleanup = null;
    }
    
    // 移除覆盖层和面板
    if (overlay) {
        overlay.remove();
        overlay = null;
    }
    
    if (overlayContainer) {
        overlayContainer.remove();
        overlayContainer = null;
    }
    
    if (panel) {
        panel.remove();
        panel = null;
    }
    
    // 清空选择状态
    selectedElement = null;
    selectedElements = [];
}

// 创建模态框
function createModal() {
    if (modalOverlay) {
        return; // 模态框已存在
    }
    
    // 创建遮罩层
    modalOverlay = document.createElement('div');
    modalOverlay.id = 'elemclip-modal-overlay';
    modalOverlay.className = 'elemclip-modal-overlay';
    // 初始隐藏
    modalOverlay.style.display = 'none';
    modalOverlay.style.pointerEvents = 'none';

    // 创建模态框容器
    const modalContainer = document.createElement('div');
    modalContainer.className = 'elemclip-modal-container';
    modalContainer.style.pointerEvents = 'auto';
    
    // 创建头部
    const modalHeader = document.createElement('div');
    modalHeader.className = 'elemclip-modal-header';
    modalHeader.innerHTML = `
        <h3>大屏预览</h3>
        <div class="elemclip-modal-header-actions">
            <button class="elemclip-modal-copy-btn" title="复制">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" class="size-6">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M15.75 17.25v3.375c0 .621-.504 1.125-1.125 1.125h-9.75a1.125 1.125 0 0 1-1.125-1.125V7.875c0-.621.504-1.125 1.125-1.125H6.75a9.06 9.06 0 0 1 1.5.124m7.5 10.376h3.375c.621 0 1.125-.504 1.125-1.125V11.25c0-4.46-3.243-8.161-7.5-8.876a9.06 9.06 0 0 0-1.5-.124H9.375c-.621 0-1.125.504-1.125 1.125v3.5m7.5 10.375H9.375a1.125 1.125 0 0 1-1.125-1.125v-9.25m12 6.625v-1.875a3.375 3.375 0 0 0-3.375-3.375h-1.5a1.125 1.125 0 0 1-1.125-1.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H9.75" />
                </svg>
            </button>
            <button class="elemclip-modal-edit-btn" title="编辑">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" class="size-6">
                    <path stroke-linecap="round" stroke-linejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0 1 15.75 21H5.25A2.25 2.25 0 0 1 3 18.75V8.25A2.25 2.25 0 0 1 5.25 6H10" />
                </svg>
            </button>
            <button class="elemclip-modal-format-btn" style="display: none;" title="格式化">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" class="size-6">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25H12" />
                </svg>
            </button>
            <button class="elemclip-modal-wordwrap-btn" title="切换自动换行">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" class="wordwrap-icon">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5m-16.5 5.25H12" />
                </svg>
            </button>
            <button class="elemclip-modal-close-btn" title="关闭">
                <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor">
                    <path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
            </button>
        </div>
    `;
    
    // 创建内容区域
    const modalContent = document.createElement('div');
    modalContent.className = 'elemclip-modal-content';

    // 创建行号容器
    const lineNumbers = document.createElement('div');
    lineNumbers.className = 'elemclip-modal-line-numbers';
    lineNumbers.id = 'elemclip-modal-line-numbers';
    modalContent.appendChild(lineNumbers);

    // 创建文本区域容器
    const textWrapper = document.createElement('div');
    textWrapper.className = 'elemclip-modal-text-wrapper';

    const modalText = document.createElement('textarea');
    modalText.id = 'elemclip-modal-text';
    modalText.className = 'elemclip-modal-text-display';
    modalText.placeholder = '暂无内容';
    textWrapper.appendChild(modalText);

    modalContent.appendChild(textWrapper);
    


    // 组装模态框 - 顺序：头部 -> 工具栏 -> 内容 -> footer(隐藏)
    modalContainer.appendChild(modalHeader);
    modalContainer.appendChild(modalContent);
    modalOverlay.appendChild(modalContainer);
    
    // 添加到页面
    document.body.appendChild(modalOverlay);
    
    // 添加事件监听
    const closeBtn = modalHeader.querySelector('.elemclip-modal-close-btn');
    const editBtn = modalHeader.querySelector('.elemclip-modal-edit-btn');
    const formatBtn = modalHeader.querySelector('.elemclip-modal-format-btn');
    const copyBtn = modalHeader.querySelector('.elemclip-modal-copy-btn');
    const wordWrapBtn = modalHeader.querySelector('.elemclip-modal-wordwrap-btn');
    
    // 关闭按钮
    closeBtn.addEventListener('click', () => {
        closeModal();
    });
    
    // 自动换行按钮
    wordWrapBtn.addEventListener('click', () => {
        toggleWordWrap();
    });
    
    // 点击遮罩层关闭
    modalOverlay.addEventListener('click', (e) => {
        if (e.target === modalOverlay) {
            closeModal();
        }
    });
    
    // ESC 键关闭
    document.addEventListener('keydown', handleModalKeydown);
    
    // 编辑按钮
    editBtn.addEventListener('click', () => {
        toggleModalEditMode();
    });
    
    // 格式化按钮
    formatBtn.addEventListener('click', () => {
        formatModalHtml();
    });
    
    // 复制按钮
    copyBtn.addEventListener('click', () => {
        copyModalText();
    });
    
    // 监听文本变化
    modalText.addEventListener('input', () => {
        // 同步到 popup（如果需要）
        chrome.runtime.sendMessage({
            action: 'MODAL_TEXT_CHANGED',
            text: modalText.value
        }, (response) => {
            if (chrome.runtime.lastError) {
                // 忽略错误，因为 popup 可能已关闭
            }
        });
    });
}

// 处理模态框键盘事件
function handleModalKeydown(e) {
    if (e.key === 'Escape' && modalOverlay && modalOverlay.style.display !== 'none') {
        closeModal();
    }
}

// 打开模态框
function openModal(text, format = null) {
    if (!modalOverlay) {
        createModal();
    }
    
    const modalText = document.getElementById('elemclip-modal-text');
    const editBtn = modalOverlay.querySelector('.elemclip-modal-edit-btn');
    const formatBtn = modalOverlay.querySelector('.elemclip-modal-format-btn');
    
    // 保存格式信息
    currentModalFormat = format;
    
    if (modalText && text) {
        modalText.value = text;
        modalText.readOnly = true;
        if (editBtn) {
            editBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" class="size-6">
                <path stroke-linecap="round" stroke-linejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0 1 15.75 21H5.25A2.25 2.25 0 0 1 3 18.75V8.25A2.25 2.25 0 0 1 5.25 6H10" />
            </svg>`;
            editBtn.title = '编辑';
            editBtn.classList.remove('btn-save');
        }
        
        // 根据格式显示/隐藏格式化按钮
        if (formatBtn) {
            if (format === 'html') {
                formatBtn.style.display = 'inline-block';
            } else {
                formatBtn.style.display = 'none';
            }
        }
        
        // 确保模态框样式正确（先显示模态框，确保 DOM 渲染）
        modalOverlay.style.display = 'flex';
        modalOverlay.style.position = 'fixed';
        modalOverlay.style.top = '0';
        modalOverlay.style.left = '0';
        modalOverlay.style.right = '0';
        modalOverlay.style.bottom = '0';
        modalOverlay.style.zIndex = '999999';
        modalOverlay.style.background = 'transparent';
        modalOverlay.style.alignItems = 'stretch';
        modalOverlay.style.justifyContent = 'flex-end';
        modalOverlay.style.padding = '0';
        modalOverlay.style.overflow = 'hidden';
        
        // 应用自动换行设置
        applyWordWrap();

        // 添加文本变化时更新行号的监听器
        modalText.addEventListener('input', updateLineNumbers);
        modalText.addEventListener('change', updateLineNumbers);

        // 添加滚动事件监听，同步行号滚动
        modalText.addEventListener('scroll', syncScroll);
        
        // 添加窗口大小变化监听，重新计算行号（自动换行时行数会变化）
        const handleModalResize = () => {
            if (modalWordWrap) {
                // 使用 setTimeout 确保在布局更新后计算
                setTimeout(() => {
                    updateLineNumbers();
                }, 0);
            }
        };
        window.addEventListener('resize', handleModalResize);
        
        // 保存清理函数，以便在关闭模态框时移除监听器
        if (!openModal._resizeHandlers) {
            openModal._resizeHandlers = [];
        }
        openModal._resizeHandlers.push(handleModalResize);
        
        // 延迟更新行号，确保 DOM 完全渲染后再计算（特别是自动换行时）
        // 使用 requestAnimationFrame 确保在浏览器完成布局后计算
        requestAnimationFrame(() => {
            requestAnimationFrame(() => {
                updateLineNumbers();
            });
        });
        
        // 聚焦到文本区域
        setTimeout(() => {
            if (modalText) {
                modalText.focus();
                // 聚焦后再次更新行号，确保计算准确
                if (modalWordWrap) {
                    updateLineNumbers();
                }
            }
        }, 100);
    }
}

// 关闭模态框
function closeModal() {
    if (modalOverlay) {
        const modalText = document.getElementById('elemclip-modal-text');
        if (modalText) {
            // 通知 popup 更新文本
            chrome.runtime.sendMessage({
                action: 'MODAL_CLOSED',
                text: modalText.value
            }, (response) => {
                if (chrome.runtime.lastError) {
                    // 忽略错误，因为 popup 可能已关闭
                }
            });
        }
        
        // 清理窗口大小变化监听器
        if (openModal._resizeHandlers && openModal._resizeHandlers.length > 0) {
            openModal._resizeHandlers.forEach(handler => {
                window.removeEventListener('resize', handler);
            });
            openModal._resizeHandlers = [];
        }
        
        modalOverlay.style.display = 'none';
    }
}

// 切换模态框编辑模式
function toggleModalEditMode() {
    if (!modalOverlay) return;
    
    const modalText = document.getElementById('elemclip-modal-text');
    const editBtn = modalOverlay.querySelector('.elemclip-modal-edit-btn');
    
    if (!modalText || !editBtn) return;
    
    const isReadOnly = modalText.readOnly;
    
    if (isReadOnly) {
        // 切换到编辑模式
        modalText.readOnly = false;
        modalText.style.background = 'white';
        modalText.style.cursor = 'text';
        // 切换到保存图标
        editBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" class="size-6">
            <path stroke-linecap="round" stroke-linejoin="round" d="M9 3.75H6.912a2.25 2.25 0 0 0-2.15 1.588L2.35 13.177a2.25 2.25 0 0 0-.1.661V18a2.25 2.25 0 0 0 2.25 2.25h15A2.25 2.25 0 0 0 21.75 18v-4.162c0-.224-.034-.447-.1-.661L19.24 5.338a2.25 2.25 0 0 0-2.15-1.588H15M2.25 13.5h3.86a2.25 2.25 0 0 1 2.012 1.244l.256.512a2.25 2.25 0 0 0 2.013 1.244h3.218a2.25 2.25 0 0 0 2.013-1.244l.256-.512a2.25 2.25 0 0 1 2.013-1.244h3.859M12 3v8.25m0 0-3-3m3 3 3-3" />
        </svg>`;
        editBtn.title = '保存';
        editBtn.classList.add('btn-save');
    } else {
        // 保存并切换回只读模式
        modalText.readOnly = true;
        modalText.style.background = 'white';
        modalText.style.cursor = 'default';
        // 切换回编辑图标
        editBtn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke-width="1.5" stroke="currentColor" class="size-6">
            <path stroke-linecap="round" stroke-linejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Zm0 0L19.5 7.125M18 14v4.75A2.25 2.25 0 0 1 15.75 21H5.25A2.25 2.25 0 0 1 3 18.75V8.25A2.25 2.25 0 0 1 5.25 6H10" />
        </svg>`;
        editBtn.title = '编辑';
        editBtn.classList.remove('btn-save');
        
        // 通知 popup 更新文本
        chrome.runtime.sendMessage({
            action: 'MODAL_TEXT_CHANGED',
            text: modalText.value
        }, (response) => {
            if (chrome.runtime.lastError) {
                // 忽略错误，因为 popup 可能已关闭
            }
        });
        
        showNotification('已保存', 'success');
    }
}

// 格式化模态框中的 HTML
function formatModalHtml() {
    const modalText = document.getElementById('elemclip-modal-text');
    if (!modalText || currentModalFormat !== 'html') return;
    
    try {
        // 检查 html_beautify 是否可用
        if (typeof html_beautify === 'undefined' && typeof window.html_beautify === 'undefined') {
            showNotification('HTML 格式化库未加载', 'error');
            return;
        }
        
        const beautify = window.html_beautify || html_beautify;
        const formatted = beautify(modalText.value, {
            indent_size: 2,
            indent_char: ' ',
            max_preserve_newlines: 2,
            preserve_newlines: true,
            keep_array_indentation: false,
            break_chained_methods: false,
            indent_scripts: 'keep',
            brace_style: 'collapse',
            space_before_conditional: true,
            unindent_chained_methods: false,
            wrap_line_length: 0,
            wrap_attributes: 'auto',
            wrap_attributes_indent_size: 2,
            end_with_newline: true
        });
        
        // 更新模态框文本为格式化后的内容
        modalText.value = formatted;

        // 重新计算行号
        updateLineNumbers();

        // 通知 popup 更新文本
        chrome.runtime.sendMessage({
            action: 'MODAL_TEXT_CHANGED',
            text: formatted
        }, (response) => {
            if (chrome.runtime.lastError) {
                // 忽略错误，因为 popup 可能已关闭
            }
        });

        showNotification('HTML 已格式化', 'success');
    } catch (error) {
        console.error('格式化 HTML 失败:', error);
        showNotification('格式化失败: ' + error.message, 'error');
    }
}

// 切换自动换行
function toggleWordWrap() {
    modalWordWrap = !modalWordWrap;
    applyWordWrap();
    // 切换自动换行后需要重新计算行号
    updateLineNumbers();
}

// 应用自动换行设置
function applyWordWrap() {
    const modalText = document.getElementById('elemclip-modal-text');
    const wordWrapBtn = modalOverlay ? modalOverlay.querySelector('.elemclip-modal-wordwrap-btn') : null;
    
    if (!modalText) return;
    
    if (modalWordWrap) {
        // 开启自动换行
        modalText.style.whiteSpace = 'pre-wrap';
        modalText.style.wordWrap = 'break-word';
        modalText.style.overflowX = 'hidden';
        modalText.style.overflowY = 'auto';
        if (wordWrapBtn) {
            wordWrapBtn.classList.add('active');
            wordWrapBtn.title = '关闭自动换行';
        }
    } else {
        // 关闭自动换行，显示横向滚动条
        modalText.style.whiteSpace = 'pre';
        modalText.style.wordWrap = 'normal';
        modalText.style.overflowX = 'auto';
        modalText.style.overflowY = 'auto';
        if (wordWrapBtn) {
            wordWrapBtn.classList.remove('active');
            wordWrapBtn.title = '开启自动换行';
        }
    }
}

// 更新行号
function updateLineNumbers() {
    const modalText = document.getElementById('elemclip-modal-text');
    const lineNumbersContainer = document.getElementById('elemclip-modal-line-numbers');

    if (!modalText || !lineNumbersContainer) return;
    
    // 检查 textarea 是否已经渲染（有宽度和高度）
    if (modalText.clientWidth === 0 || modalText.clientHeight === 0) {
        // 如果还没有渲染，延迟计算
        requestAnimationFrame(() => {
            updateLineNumbers();
        });
        return;
    }

    let lineCount = 1;

    if (modalWordWrap) {
        // 自动换行模式：计算实际渲染的行数
        // 使用 textarea 的 scrollHeight 来计算实际内容高度
        const computedStyle = window.getComputedStyle(modalText);
        const lineHeight = parseFloat(computedStyle.lineHeight);
        
        // 获取 textarea 的内容高度（scrollHeight 包含 padding）
        const scrollHeight = modalText.scrollHeight;
        const paddingTop = parseFloat(computedStyle.paddingTop) || 0;
        const paddingBottom = parseFloat(computedStyle.paddingBottom) || 0;
        
        // 计算实际内容高度（减去 padding）
        const contentHeight = scrollHeight - paddingTop - paddingBottom;
        
        // 根据行高计算行数
        if (lineHeight > 0 && contentHeight > 0) {
            lineCount = Math.max(Math.ceil(contentHeight / lineHeight), 1);
        } else {
            // 如果 lineHeight 无效或内容高度为 0，使用字体大小的 1.6 倍作为默认行高
            const fontSize = parseFloat(computedStyle.fontSize) || 14;
            const defaultLineHeight = fontSize * 1.6;
            if (contentHeight > 0) {
                lineCount = Math.max(Math.ceil(contentHeight / defaultLineHeight), 1);
            } else {
                // 如果内容高度为 0，至少显示 1 行
                lineCount = 1;
            }
        }
    } else {
        // 非自动换行模式：只计算文本中的换行符
        const lines = modalText.value.split('\n');
        lineCount = Math.max(lines.length, 1);
    }

    // 生成行号 HTML
    let lineNumbersHTML = '';
    for (let i = 1; i <= lineCount; i++) {
        lineNumbersHTML += `<div class="elemclip-modal-line-number">${i}</div>`;
    }

    lineNumbersContainer.innerHTML = lineNumbersHTML;

    // 同步滚动位置
    syncScroll();
}

// 同步文本区域和行号的滚动
function syncScroll() {
    const modalText = document.getElementById('elemclip-modal-text');
    const lineNumbersContainer = document.getElementById('elemclip-modal-line-numbers');

    if (!modalText || !lineNumbersContainer) return;

    lineNumbersContainer.scrollTop = modalText.scrollTop;
}

// 复制模态框文本
function copyModalText() {
    const modalText = document.getElementById('elemclip-modal-text');
    if (!modalText) return;

    copyToClipboard(modalText.value).then(() => {
        showNotification('已复制到剪贴板！', 'success');
    }).catch(err => {
        showNotification('复制失败: ' + err.message, 'error');
    });
}

// 监听来自 background script 的消息
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'ENABLE_SELECTION') {
        enableSelection();
        sendResponse({ success: true });
    } else if (message.action === 'DISABLE_SELECTION') {
        disableSelection();
        sendResponse({ success: true });
    } else if (message.action === 'OPEN_MODAL') {
        openModal(message.text, message.format);
        sendResponse({ success: true });
    }
    
    return true; // 保持消息通道开放
});

} // 结束防止重复注入的检查

