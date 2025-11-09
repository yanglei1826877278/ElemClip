// ElemClip - 后台脚本
// 处理消息和命令

// 存储提取的文本历史
let textHistory = [];

// 监听扩展安装
chrome.runtime.onInstalled.addListener((details) => {
    if (details.reason === 'install') {
        console.log('ElemClip 已安装');
    } else if (details.reason === 'update') {
        console.log('ElemClip 已更新');
    }
});

// 监听快捷键命令
chrome.commands.onCommand.addListener((command) => {
    if (command === 'activate_extension') {
        activateSelection();
    }
});

// 激活选择模式
function activateSelection() {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const tab = tabs[0];
        if (!tab || !tab.url) {
            console.error('无法获取当前标签页信息');
            return;
        }
        
        // 检查是否是有效的网页
        if (!tab.url.startsWith('http://') && !tab.url.startsWith('https://')) {
            console.log('请在网页上使用此功能');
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
                        return;
                    }
                    
                    // 注入完成后，等待一下再发送消息
                    setTimeout(() => {
                        chrome.tabs.sendMessage(tab.id, { action: 'ENABLE_SELECTION' }, (response) => {
                            if (chrome.runtime.lastError) {
                                console.error('发送消息失败:', chrome.runtime.lastError);
                            } else {
                                console.log('选择模式已激活');
                            }
                        });
                    }, 200);
                });
            } else {
                console.log('选择模式已激活');
            }
        });
    });
}

// 监听来自 content script 的消息
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message.action === 'TEXT_EXTRACTED') {
        // 保存提取的文本到历史记录
        const textData = {
            text: message.text,
            url: message.url,
            format: message.format || 'text', // 保存格式信息
            timestamp: Date.now()
        };
        
        textHistory.unshift(textData);
        
        // 只保留最近 50 条记录
        if (textHistory.length > 50) {
            textHistory = textHistory.slice(0, 50);
        }
        
        // 通知 popup 更新
        chrome.runtime.sendMessage({
            action: 'TEXT_HISTORY_UPDATED',
            text: message.text,
            history: textHistory
        }).catch(() => {
            // popup 可能未打开，忽略错误
        });
        
        sendResponse({ success: true });
    } else if (message.action === 'GET_TEXT_HISTORY') {
        sendResponse({ history: textHistory });
    } else if (message.action === 'CLEAR_TEXT_HISTORY') {
        textHistory = [];
        sendResponse({ success: true });
    }
    
    return true; // 保持消息通道开放
});

