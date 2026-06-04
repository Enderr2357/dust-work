(function () {
    "use strict";

    const EXTENSION_NAME = "RedDust";
    const STATE_KEY = "redDust";
    const SYSTEM_BLOCK_REGEX = /<SYSTEM>([\s\S]*?)<\/SYSTEM>/gi;
    const PERIODS = ["清晨", "上午", "中午", "下午", "傍晚", "夜晚", "深夜"];
    const MONTHS = ["一月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "十一月", "十二月"];
    const WEATHER_LIST = ["晴", "阴", "小雨", "大雨", "暴雪", "沙尘", "雷暴"];

    const DEFAULT_STATE = {
        version: 1,
        money: 0,
        points: 0,
        fame: 0,
        inn: {
            level: 1,
            exp: 0,
        },
        time: {
            day: 1,
            monthIndex: 0,
            periodIndex: 0,
            weather: "晴",
        },
        inventory: {},
        affection: {},
        quests: {},
        sectReputation: {},
        npcs: {},
        history: [],
    };

    function clone(value) {
        return JSON.parse(JSON.stringify(value));
    }

    function clamp(value, min, max) {
        return Math.min(max, Math.max(min, value));
    }

    function toInteger(value, fallback = 0) {
        const match = String(value ?? "").trim().match(/^[+-]?\d+/);
        if (!match) {
            return fallback;
        }

        return Number.parseInt(match[0], 10);
    }

    function isSignedNumber(value) {
        return /^[+-]\d+/.test(String(value ?? "").trim());
    }

    function getContext() {
        return window.SillyTavern?.getContext?.();
    }

    function mergeDefaults(target, defaults) {
        for (const [key, value] of Object.entries(defaults)) {
            if (target[key] === undefined) {
                target[key] = clone(value);
                continue;
            }

            if (
                value &&
                typeof value === "object" &&
                !Array.isArray(value) &&
                target[key] &&
                typeof target[key] === "object" &&
                !Array.isArray(target[key])
            ) {
                mergeDefaults(target[key], value);
            }
        }

        return target;
    }

    function getState(ctx = getContext()) {
        if (!ctx) {
            throw new Error("SillyTavern context is not ready.");
        }

        if (!ctx.chatMetadata) {
            ctx.chatMetadata = {};
        }

        if (!ctx.chatMetadata[STATE_KEY]) {
            ctx.chatMetadata[STATE_KEY] = clone(DEFAULT_STATE);
        }

        return mergeDefaults(ctx.chatMetadata[STATE_KEY], DEFAULT_STATE);
    }

    async function saveState(ctx = getContext()) {
        if (ctx?.saveMetadata) {
            await ctx.saveMetadata();
            return;
        }

        console.warn(`[${EXTENSION_NAME}] ctx.saveMetadata is not available.`);
    }

    function normalizeLine(line) {
        return String(line ?? "")
            .trim()
            .replace(/：/g, ":");
    }

    function parseSystemText(systemText) {
        const commands = [];
        const lines = String(systemText ?? "")
            .split(/\r?\n/)
            .map(normalizeLine)
            .filter(Boolean);

        for (const line of lines) {
            const separatorIndex = line.indexOf(":");
            if (separatorIndex === -1) {
                commands.push({
                    type: line.toUpperCase(),
                    raw: line,
                    args: [],
                });
                continue;
            }

            const type = line.slice(0, separatorIndex).trim().toUpperCase();
            const rest = line.slice(separatorIndex + 1).trim();
            const args = rest
                .split(":")
                .map((part) => part.trim())
                .filter((part) => part.length > 0);

            commands.push({
                type,
                raw: line,
                args,
            });
        }

        return commands;
    }

    function extractSystemCommands(text) {
        const commands = [];
        const source = String(text ?? "");
        let match;

        SYSTEM_BLOCK_REGEX.lastIndex = 0;

        while ((match = SYSTEM_BLOCK_REGEX.exec(source)) !== null) {
            commands.push(...parseSystemText(match[1]));
        }

        return commands;
    }

    function getMessageText(firstArg) {
        const ctx = getContext();
        let message = firstArg;

        if (
            typeof firstArg === "number" ||
            (typeof firstArg === "string" && /^\d+$/.test(firstArg))
        ) {
            message = ctx?.chat?.[Number(firstArg)];
        }

        if (typeof message === "string") {
            return message;
        }

        return message?.mes || message?.message || message?.text || "";
    }

    function pushHistory(state, command, result) {
        state.history.push({
            at: new Date().toISOString(),
            command: command.raw,
            result,
        });

        if (state.history.length > 50) {
            state.history.splice(0, state.history.length - 50);
        }
    }

    function addDelta(state, key, command, label) {
        const delta = toInteger(command.args[0]);
        state[key] += delta;
        pushHistory(state, command, `${label}${delta >= 0 ? "+" : ""}${delta}`);
        return true;
    }

    function changeInventory(state, command, sign) {
        const itemName = command.args[0];
        if (!itemName) {
            return false;
        }

        const count = Math.max(1, Math.abs(toInteger(command.args[1], 1)));
        const oldCount = state.inventory[itemName] || 0;
        const newCount = Math.max(0, oldCount + sign * count);

        if (newCount === 0) {
            delete state.inventory[itemName];
        } else {
            state.inventory[itemName] = newCount;
        }

        pushHistory(
            state,
            command,
            `${sign > 0 ? "获得" : "移除"}${itemName} x${count}`
        );
        return true;
    }

    function advanceTime(state, amount) {
        let steps = Math.max(0, amount);

        while (steps > 0) {
            state.time.periodIndex += 1;

            if (state.time.periodIndex >= PERIODS.length) {
                state.time.periodIndex = 0;
                state.time.day += 1;
            }

            steps -= 1;
        }
    }

    function applyCommand(state, command) {
        switch (command.type) {
            case "MONEY":
                return addDelta(state, "money", command, "银两");

            case "POINTS":
                return addDelta(state, "points", command, "积分");

            case "FAME":
                return addDelta(state, "fame", command, "名望");

            case "TIME": {
                const delta = toInteger(command.args[0]);
                advanceTime(state, delta);
                pushHistory(state, command, `时间推进${delta}`);
                return true;
            }

            case "MONTH": {
                const value = command.args[0];
                if (!value) {
                    return false;
                }

                if (isSignedNumber(value)) {
                    const delta = toInteger(value);
                    state.time.monthIndex = ((state.time.monthIndex + delta) % MONTHS.length + MONTHS.length) % MONTHS.length;
                } else {
                    const index = MONTHS.indexOf(value);
                    if (index !== -1) {
                        state.time.monthIndex = index;
                    }
                }

                pushHistory(state, command, `月份=${MONTHS[state.time.monthIndex]}`);
                return true;
            }

            case "WEATHER": {
                const weather = command.args[0];
                if (!weather) {
                    return false;
                }

                if (!WEATHER_LIST.includes(weather)) {
                    console.warn(`[${EXTENSION_NAME}] Unknown weather value:`, weather);
                }

                state.time.weather = weather;
                pushHistory(state, command, `天气=${weather}`);
                return true;
            }

            case "ITEM_ADD":
                return changeInventory(state, command, 1);

            case "ITEM_REMOVE":
                return changeInventory(state, command, -1);

            case "AFFECTION": {
                const name = command.args[0];
                const delta = toInteger(command.args[1]);
                if (!name) {
                    return false;
                }

                const oldValue = state.affection[name] || 0;
                state.affection[name] = clamp(oldValue + delta, -100, 100);
                pushHistory(state, command, `${name}好感${delta >= 0 ? "+" : ""}${delta}`);
                return true;
            }

            case "QUEST_START": {
                const questName = command.args[0];
                if (!questName) {
                    return false;
                }

                state.quests[questName] = {
                    status: "进行中",
                    type: command.args[1] || state.quests[questName]?.type || "未分类",
                    updatedAt: new Date().toISOString(),
                };
                pushHistory(state, command, `任务开始:${questName}`);
                return true;
            }

            case "QUEST_COMPLETE": {
                const questName = command.args[0];
                if (!questName) {
                    return false;
                }

                state.quests[questName] = {
                    ...(state.quests[questName] || {}),
                    status: "已完成",
                    updatedAt: new Date().toISOString(),
                };
                pushHistory(state, command, `任务完成:${questName}`);
                return true;
            }

            case "QUEST_FAIL": {
                const questName = command.args[0];
                if (!questName) {
                    return false;
                }

                state.quests[questName] = {
                    ...(state.quests[questName] || {}),
                    status: "失败",
                    updatedAt: new Date().toISOString(),
                };
                pushHistory(state, command, `任务失败:${questName}`);
                return true;
            }

            case "INN_EXP": {
                const delta = toInteger(command.args[0]);
                state.inn.exp = Math.max(0, state.inn.exp + delta);
                pushHistory(state, command, `客栈经验${delta >= 0 ? "+" : ""}${delta}`);
                return true;
            }

            case "INN_LEVEL": {
                const value = command.args[0];
                if (!value) {
                    return false;
                }

                if (isSignedNumber(value)) {
                    state.inn.level = Math.max(1, state.inn.level + toInteger(value));
                } else {
                    state.inn.level = Math.max(1, toInteger(value, state.inn.level));
                }

                pushHistory(state, command, `客栈等级=${state.inn.level}`);
                return true;
            }

            case "SECT_REPUTATION": {
                const sectName = command.args[0];
                const delta = toInteger(command.args[1]);
                if (!sectName) {
                    return false;
                }

                state.sectReputation[sectName] = (state.sectReputation[sectName] || 0) + delta;
                pushHistory(state, command, `${sectName}声望${delta >= 0 ? "+" : ""}${delta}`);
                return true;
            }

            case "NPC_CREATE": {
                const npcName = command.args[0];
                if (!npcName) {
                    return false;
                }

                state.npcs[npcName] = {
                    ...(state.npcs[npcName] || {}),
                    status: "存在",
                    note: command.args.slice(1).join(":") || state.npcs[npcName]?.note || "",
                    updatedAt: new Date().toISOString(),
                };
                pushHistory(state, command, `NPC出现:${npcName}`);
                return true;
            }

            case "NPC_REMOVE": {
                const npcName = command.args[0];
                if (!npcName) {
                    return false;
                }

                state.npcs[npcName] = {
                    ...(state.npcs[npcName] || {}),
                    status: "离开",
                    updatedAt: new Date().toISOString(),
                };
                pushHistory(state, command, `NPC离开:${npcName}`);
                return true;
            }

            default:
                console.warn(`[${EXTENSION_NAME}] Unknown SYSTEM command:`, command.raw);
                return false;
        }
    }

    function summarizeState(state) {
        return [
            `银两=${state.money}`,
            `积分=${state.points}`,
            `名望=${state.fame}`,
            `客栈等级=${state.inn.level}`,
            `客栈经验=${state.inn.exp}`,
            `日期=${MONTHS[state.time.monthIndex]} 第${state.time.day}日`,
            `时间=${PERIODS[state.time.periodIndex]}`,
            `天气=${state.time.weather}`,
        ].join("\n");
    }

    function buildGameStatePrompt(state = getState()) {
        const inventoryLines = Object.entries(state.inventory)
            .map(([name, count]) => `${name} x${count}`);
        const affectionLines = Object.entries(state.affection)
            .map(([name, value]) => `${name}=${value}`);
        const questLines = Object.entries(state.quests)
            .map(([name, quest]) => `${name}=${quest.status || "未知"}`);
        const sectLines = Object.entries(state.sectReputation)
            .map(([name, value]) => `${name}=${value}`);
        const npcLines = Object.entries(state.npcs)
            .map(([name, npc]) => `${name}=${npc.status || "存在"}`);

        return [
            "[GAME_STATE]",
            summarizeState(state),
            "库存:",
            ...(inventoryLines.length ? inventoryLines : ["无"]),
            "NPC关系:",
            ...(affectionLines.length ? affectionLines : ["无"]),
            "任务:",
            ...(questLines.length ? questLines : ["无"]),
            "门派声望:",
            ...(sectLines.length ? sectLines : ["无"]),
            "NPC状态:",
            ...(npcLines.length ? npcLines : ["无"]),
            "[/GAME_STATE]",
        ].join("\n");
    }

    async function applySystemText(text, source = "manual") {
        const commands = extractSystemCommands(text);

        if (!commands.length) {
            console.log(`[${EXTENSION_NAME}] No SYSTEM commands found.`, { source, text });
            return {
                applied: 0,
                commands: [],
            };
        }

        const ctx = getContext();
        const state = getState(ctx);
        let applied = 0;

        for (const command of commands) {
            if (applyCommand(state, command)) {
                applied += 1;
            }
        }

        if (applied > 0) {
            await saveState(ctx);
        }

        console.log(`[${EXTENSION_NAME}] SYSTEM applied.`, {
            source,
            applied,
            commands,
            state: clone(state),
        });

        const message = `${applied} 条系统指令已处理\n\n${summarizeState(state)}`;

        if (window.toastr?.success) {
            window.toastr.success(message, EXTENSION_NAME);
        } else {
            console.log(`[${EXTENSION_NAME}] ${message}`);
        }

        return {
            applied,
            commands,
            state,
        };
    }

    async function handleMessageReceived(firstArg, type) {
        try {
            const text = getMessageText(firstArg);

            console.log(`[${EXTENSION_NAME}] MESSAGE_RECEIVED`, {
                firstArg,
                type,
                text,
            });

            await applySystemText(text, "MESSAGE_RECEIVED");
        } catch (err) {
            console.error(`[${EXTENSION_NAME}]`, err);
        }
    }

    function attachDebugApi() {
        window.redDustShowMoney = function () {
            const state = getState();
            console.log(`[${EXTENSION_NAME}] Money:`, state.money);
            alert(`当前银两: ${state.money}`);
        };

        window.redDustShowState = function () {
            const state = getState();
            console.log(`[${EXTENSION_NAME}] State:`, clone(state));
            alert(buildGameStatePrompt(state));
            return state;
        };

        window.redDustBuildGameStatePrompt = function () {
            const prompt = buildGameStatePrompt();
            console.log(prompt);
            return prompt;
        };

        window.redDustApply = async function (text) {
            return applySystemText(text, "manual");
        };

        window.redDustResetState = async function () {
            const ctx = getContext();
            ctx.chatMetadata[STATE_KEY] = clone(DEFAULT_STATE);
            await saveState(ctx);
            console.log(`[${EXTENSION_NAME}] State reset.`);
            return ctx.chatMetadata[STATE_KEY];
        };
    }

    function waitForST() {
        if (!window.SillyTavern?.getContext) {
            setTimeout(waitForST, 1000);
            return;
        }

        const ctx = getContext();

        if (!ctx?.eventSource || !ctx?.event_types) {
            console.error(`[${EXTENSION_NAME}] eventSource not found.`);
            return;
        }

        const eventName = ctx.event_types.MESSAGE_RECEIVED;
        const previous = window.redDustInnExtension;

        if (previous?.eventSource && previous?.messageHandler) {
            previous.eventSource.off?.(previous.eventName, previous.messageHandler);
            previous.eventSource.removeListener?.(previous.eventName, previous.messageHandler);
        }

        ctx.eventSource.on(eventName, handleMessageReceived);

        window.redDustInnExtension = {
            eventSource: ctx.eventSource,
            eventName,
            messageHandler: handleMessageReceived,
            getState,
            applySystemText,
            buildGameStatePrompt,
        };

        attachDebugApi();
        getState(ctx);

        console.log(`[${EXTENSION_NAME}] Loaded.`, {
            eventName,
            state: clone(ctx.chatMetadata[STATE_KEY]),
        });
    }

    waitForST();
})();
