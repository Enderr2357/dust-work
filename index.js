(function () {
    "use strict";

    const EXTENSION_NAME = "RedDust";
    const STATE_KEY = "redDust";
    const SYSTEM_BLOCK_REGEX = /<SYSTEM>([\s\S]*?)<\/SYSTEM>/gi;
    const EVENT_BLOCK_REGEX = /<EVENT>([\s\S]*?)<\/EVENT>/gi;
    const PERIODS = ["清晨", "上午", "中午", "下午", "傍晚", "夜晚", "深夜"];
    const MONTHS = ["一月", "二月", "三月", "四月", "五月", "六月", "七月", "八月", "九月", "十月", "十一月", "十二月"];
    const WEATHER_LIST = ["晴", "阴", "小雨", "大雨", "暴雪", "沙尘", "雷暴"];
    const RELATION_DELTAS = {
        大幅下降: -15,
        中幅下降: -10,
        小幅下降: -5,
        无变化: 0,
        小幅提升: 5,
        中幅提升: 10,
        大幅提升: 15,
    };
    const SECT_DELTAS = {
        敌意增加: -10,
        小幅下降: -5,
        无变化: 0,
        小幅提升: 5,
        中幅提升: 10,
        大幅提升: 15,
    };
    const GUEST_RULES = {
        普通客人: { money: 8, exp: 2 },
        商人: { money: 15, exp: 3 },
        书生: { money: 10, exp: 2 },
        猎户: { money: 10, exp: 2 },
        镖师: { money: 20, exp: 4 },
        江湖客: { money: 25, exp: 5 },
        贵客: { money: 50, exp: 8 },
    };
    const FOOD_RULES = {
        米饭: { money: 2, exp: 1 },
        馒头: { money: 2, exp: 1 },
        烧鸡: { money: 6, exp: 1 },
        牛肉: { money: 8, exp: 2 },
        清茶: { money: 3, exp: 1 },
        黄酒: { money: 5, exp: 1 },
        女儿红: { money: 12, exp: 2 },
    };
    const TIME_PASS_RULES = {
        普通对话: 0,
        接待客人: 1,
        经营行动: 1,
        调查: 2,
        江湖事件: 2,
        大型事件: 3,
        休息: 4,
    };
    const KNOWN_EVENTS = new Set([
        "TIME_PASS",
        "GUEST_STAY",
        "SERVE_FOOD",
        "ITEM_GAIN",
        "ITEM_LOSE",
        "SKILL_GAIN",
        "SKILL_LEVEL",
        "AFFECTION_EVENT",
        "QUEST_EVENT",
        "NPC_EVENT",
        "SECT_EVENT",
        "INN_EVENT",
        "WEATHER_EVENT",
        "MONTH_EVENT",
        "RECIPE_GAIN",
        "BUILDING_UNLOCK",
    ]);
    const KNOWN_COMMANDS = new Set([
        "MONEY",
        "POINTS",
        "FAME",
        "TIME",
        "MONTH",
        "WEATHER",
        "ITEM_ADD",
        "ITEM_REMOVE",
        "AFFECTION",
        "QUEST_START",
        "QUEST_COMPLETE",
        "QUEST_FAIL",
        "INN_EXP",
        "INN_LEVEL",
        "SECT_REPUTATION",
        "NPC_CREATE",
        "NPC_REMOVE",
    ]);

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
        martialArts: {},
        equipment: {},
        recipes: {},
        buildings: {},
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
                console.warn(`[${EXTENSION_NAME}] Ignored incomplete SYSTEM line:`, line);
                continue;
            }

            const type = line.slice(0, separatorIndex).trim().toUpperCase();
            if (!KNOWN_COMMANDS.has(type)) {
                console.warn(`[${EXTENSION_NAME}] Ignored unknown SYSTEM line:`, line);
                continue;
            }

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

    function parseEventText(eventText) {
        const events = [];
        const lines = String(eventText ?? "")
            .split(/\r?\n/)
            .map(normalizeLine)
            .filter(Boolean);

        for (const line of lines) {
            const separatorIndex = line.indexOf(":");
            if (separatorIndex === -1) {
                console.warn(`[${EXTENSION_NAME}] Ignored incomplete EVENT line:`, line);
                continue;
            }

            const type = line.slice(0, separatorIndex).trim().toUpperCase();
            if (!KNOWN_EVENTS.has(type)) {
                console.warn(`[${EXTENSION_NAME}] Ignored unknown EVENT line:`, line);
                continue;
            }

            const rest = line.slice(separatorIndex + 1).trim();
            const args = rest
                .split(":")
                .map((part) => part.trim())
                .filter((part) => part.length > 0);

            events.push({
                type,
                raw: line,
                args,
            });
        }

        return events;
    }

    function extractSystemCommands(text) {
        const commands = [];
        const source = String(text ?? "");
        let match;

        SYSTEM_BLOCK_REGEX.lastIndex = 0;

        while ((match = SYSTEM_BLOCK_REGEX.exec(source)) !== null) {
            commands.push(...parseSystemText(match[1]));
        }

        const lastOpenIndex = source.toUpperCase().lastIndexOf("<SYSTEM>");
        const lastCloseIndex = source.toUpperCase().lastIndexOf("</SYSTEM>");
        if (lastOpenIndex !== -1 && lastOpenIndex > lastCloseIndex) {
            const partialSystemText = source.slice(lastOpenIndex + "<SYSTEM>".length);
            const completeLines = partialSystemText.replace(/\r?\n?[^\r\n]*$/, "");

            if (completeLines.trim()) {
                console.warn(`[${EXTENSION_NAME}] Parsing incomplete SYSTEM block.`);
                commands.push(...parseSystemText(completeLines));
            }
        }

        return commands;
    }

    function extractEventCommands(text) {
        const events = [];
        const source = String(text ?? "");
        let match;

        EVENT_BLOCK_REGEX.lastIndex = 0;

        while ((match = EVENT_BLOCK_REGEX.exec(source)) !== null) {
            events.push(...parseEventText(match[1]));
        }

        const upperSource = source.toUpperCase();
        const lastOpenIndex = upperSource.lastIndexOf("<EVENT>");
        const lastCloseIndex = upperSource.lastIndexOf("</EVENT>");
        if (lastOpenIndex !== -1 && lastOpenIndex > lastCloseIndex) {
            const partialEventText = source.slice(lastOpenIndex + "<EVENT>".length);
            const completeLines = partialEventText.replace(/\r?\n?[^\r\n]*$/, "");

            if (completeLines.trim()) {
                console.warn(`[${EXTENSION_NAME}] Parsing incomplete EVENT block.`);
                events.push(...parseEventText(completeLines));
            }
        }

        return events;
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

    function getObjectEntries(value) {
        return Object.entries(value || {});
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

    function changeNamedCount(collection, name, count, removeWhenZero = true) {
        if (!name) {
            return 0;
        }

        const oldCount = collection[name] || 0;
        const newCount = Math.max(0, oldCount + count);

        if (removeWhenZero && newCount === 0) {
            delete collection[name];
        } else {
            collection[name] = newCount;
        }

        return newCount - oldCount;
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

    function applyEvent(state, event) {
        switch (event.type) {
            case "TIME_PASS": {
                const reason = event.args[0] || "经营行动";
                const steps = TIME_PASS_RULES[reason] ?? toInteger(event.args[1], 1);
                advanceTime(state, steps);
                pushHistory(state, event, `事件时间推进:${reason}+${steps}`);
                return true;
            }

            case "GUEST_STAY": {
                const guestType = event.args[0] || "普通客人";
                const count = Math.max(1, toInteger(event.args[1], 1));
                const rule = GUEST_RULES[guestType] || GUEST_RULES.普通客人;
                state.money += rule.money * count;
                state.inn.exp = Math.max(0, state.inn.exp + rule.exp * count);
                pushHistory(state, event, `${guestType}入住x${count}:银两+${rule.money * count},客栈经验+${rule.exp * count}`);
                return true;
            }

            case "SERVE_FOOD": {
                const itemName = event.args[0];
                if (!itemName) {
                    return false;
                }

                const count = Math.max(1, toInteger(event.args[1], 1));
                const rule = FOOD_RULES[itemName] || { money: 4, exp: 1 };
                const available = state.inventory[itemName] || 0;
                const served = Math.min(count, available);

                if (served <= 0) {
                    pushHistory(state, event, `${itemName}库存不足，未结算`);
                    return true;
                }

                changeNamedCount(state.inventory, itemName, -served);
                state.money += rule.money * served;
                state.inn.exp = Math.max(0, state.inn.exp + rule.exp * served);
                pushHistory(state, event, `售出${itemName}x${served}:银两+${rule.money * served},客栈经验+${rule.exp * served}`);
                return true;
            }

            case "ITEM_GAIN": {
                const itemName = event.args[0];
                if (!itemName) {
                    return false;
                }

                const count = Math.max(1, toInteger(event.args[1], 1));
                changeNamedCount(state.inventory, itemName, count);
                pushHistory(state, event, `获得${itemName}x${count}`);
                return true;
            }

            case "ITEM_LOSE": {
                const itemName = event.args[0];
                if (!itemName) {
                    return false;
                }

                const count = Math.max(1, toInteger(event.args[1], 1));
                const changed = changeNamedCount(state.inventory, itemName, -count);
                pushHistory(state, event, `失去${itemName}x${Math.abs(changed)}`);
                return true;
            }

            case "SKILL_GAIN": {
                const skillName = event.args[0];
                if (!skillName) {
                    return false;
                }

                state.martialArts[skillName] = {
                    level: Math.max(1, toInteger(event.args[1], 1)),
                    note: event.args.slice(2).join(":"),
                    updatedAt: new Date().toISOString(),
                };
                pushHistory(state, event, `习得武功:${skillName}`);
                return true;
            }

            case "SKILL_LEVEL": {
                const skillName = event.args[0];
                if (!skillName) {
                    return false;
                }

                const delta = toInteger(event.args[1], 1);
                const current = state.martialArts[skillName] || { level: 0, note: "" };
                state.martialArts[skillName] = {
                    ...current,
                    level: Math.max(1, (current.level || 0) + delta),
                    updatedAt: new Date().toISOString(),
                };
                pushHistory(state, event, `${skillName}等级${delta >= 0 ? "+" : ""}${delta}`);
                return true;
            }

            case "AFFECTION_EVENT": {
                const name = event.args[0];
                const changeName = event.args[1] || "小幅提升";
                if (!name) {
                    return false;
                }

                const delta = RELATION_DELTAS[changeName] ?? toInteger(changeName, 0);
                state.affection[name] = clamp((state.affection[name] || 0) + delta, -100, 100);
                pushHistory(state, event, `${name}好感${delta >= 0 ? "+" : ""}${delta}`);
                return true;
            }

            case "QUEST_EVENT": {
                const questName = event.args[0];
                const action = event.args[1] || "开始";
                if (!questName) {
                    return false;
                }

                const statusMap = {
                    开始: "进行中",
                    接取: "进行中",
                    进展: "进行中",
                    完成: "已完成",
                    失败: "失败",
                };
                state.quests[questName] = {
                    ...(state.quests[questName] || {}),
                    status: statusMap[action] || action,
                    type: event.args[2] || state.quests[questName]?.type || "未分类",
                    note: event.args.slice(3).join(":") || state.quests[questName]?.note || "",
                    updatedAt: new Date().toISOString(),
                };
                pushHistory(state, event, `任务${questName}:${state.quests[questName].status}`);
                return true;
            }

            case "NPC_EVENT": {
                const npcName = event.args[0];
                const action = event.args[1] || "出现";
                if (!npcName) {
                    return false;
                }

                const statusMap = {
                    出现: "存在",
                    入住: "入住",
                    离开: "离开",
                    失踪: "失踪",
                    死亡: "死亡",
                };
                state.npcs[npcName] = {
                    ...(state.npcs[npcName] || {}),
                    status: statusMap[action] || action,
                    note: event.args.slice(2).join(":") || state.npcs[npcName]?.note || "",
                    updatedAt: new Date().toISOString(),
                };
                pushHistory(state, event, `NPC${npcName}:${state.npcs[npcName].status}`);
                return true;
            }

            case "SECT_EVENT": {
                const sectName = event.args[0];
                const changeName = event.args[1] || "小幅提升";
                if (!sectName) {
                    return false;
                }

                const delta = SECT_DELTAS[changeName] ?? toInteger(changeName, 0);
                state.sectReputation[sectName] = (state.sectReputation[sectName] || 0) + delta;
                pushHistory(state, event, `${sectName}声望${delta >= 0 ? "+" : ""}${delta}`);
                return true;
            }

            case "INN_EVENT": {
                const action = event.args[0] || "经营成长";
                if (action === "升级") {
                    state.inn.level = Math.max(1, state.inn.level + 1);
                    pushHistory(state, event, `客栈等级=${state.inn.level}`);
                    return true;
                }

                const exp = Math.max(0, toInteger(event.args[1], 5));
                state.inn.exp = Math.max(0, state.inn.exp + exp);
                pushHistory(state, event, `客栈事件:${action},经验+${exp}`);
                return true;
            }

            case "WEATHER_EVENT": {
                const weather = event.args[0];
                if (!weather) {
                    return false;
                }

                state.time.weather = weather;
                pushHistory(state, event, `天气=${weather}`);
                return true;
            }

            case "MONTH_EVENT": {
                const month = event.args[0];
                const index = MONTHS.indexOf(month);
                if (index === -1) {
                    return false;
                }

                state.time.monthIndex = index;
                pushHistory(state, event, `月份=${month}`);
                return true;
            }

            case "RECIPE_GAIN": {
                const recipeName = event.args[0];
                if (!recipeName) {
                    return false;
                }

                state.recipes[recipeName] = {
                    status: "已掌握",
                    note: event.args.slice(1).join(":"),
                    updatedAt: new Date().toISOString(),
                };
                pushHistory(state, event, `获得配方:${recipeName}`);
                return true;
            }

            case "BUILDING_UNLOCK": {
                const buildingName = event.args[0];
                if (!buildingName) {
                    return false;
                }

                state.buildings[buildingName] = {
                    status: "已解锁",
                    note: event.args.slice(1).join(":"),
                    updatedAt: new Date().toISOString(),
                };
                pushHistory(state, event, `解锁建筑:${buildingName}`);
                return true;
            }

            default:
                console.warn(`[${EXTENSION_NAME}] Unknown EVENT command:`, event.raw);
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
        const martialArtLines = Object.entries(state.martialArts)
            .map(([name, skill]) => `${name}=第${skill.level || 1}层`);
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
            "武功:",
            ...(martialArtLines.length ? martialArtLines : ["无"]),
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

    function escapeHtml(value) {
        return String(value ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }

    function renderEmpty(text = "暂无记录") {
        return `<div class="rd-empty">${escapeHtml(text)}</div>`;
    }

    function renderMetric(label, value) {
        return `
            <div class="rd-metric">
                <span>${escapeHtml(label)}</span>
                <strong>${escapeHtml(value)}</strong>
            </div>
        `;
    }

    function renderCountList(collection, unit = "") {
        const entries = getObjectEntries(collection);
        if (!entries.length) {
            return renderEmpty();
        }

        return entries
            .map(([name, count]) => `
                <div class="rd-list-row">
                    <span>${escapeHtml(name)}</span>
                    <strong>${escapeHtml(count)}${escapeHtml(unit)}</strong>
                </div>
            `)
            .join("");
    }

    function renderObjectList(collection, formatter) {
        const entries = getObjectEntries(collection);
        if (!entries.length) {
            return renderEmpty();
        }

        return entries
            .map(([name, value]) => formatter(name, value))
            .join("");
    }

    function renderHistory(state) {
        const entries = (state.history || []).slice(-12).reverse();
        if (!entries.length) {
            return renderEmpty("尚无江湖记录");
        }

        return entries
            .map((entry) => `
                <div class="rd-history-row">
                    <span>${escapeHtml(entry.result || entry.command)}</span>
                    <small>${escapeHtml((entry.at || "").replace("T", " ").slice(0, 19))}</small>
                </div>
            `)
            .join("");
    }

    function buildPanelHtml(state) {
        return `
            <div class="rd-panel-head">
                <div>
                    <div class="rd-panel-kicker">红尘客栈系统</div>
                    <h2>掌柜账簿</h2>
                </div>
                <button class="rd-close" type="button" title="关闭">×</button>
            </div>
            <div class="rd-overview">
                ${renderMetric("银两", state.money)}
                ${renderMetric("积分", state.points)}
                ${renderMetric("名望", state.fame)}
                ${renderMetric("客栈", `LV${state.inn.level}`)}
                ${renderMetric("经验", state.inn.exp)}
                ${renderMetric("时辰", PERIODS[state.time.periodIndex])}
                ${renderMetric("日期", `${MONTHS[state.time.monthIndex]} 第${state.time.day}日`)}
                ${renderMetric("天气", state.time.weather)}
            </div>
            <div class="rd-tabs" role="tablist">
                <button class="active" data-rd-tab="items" type="button">行囊</button>
                <button data-rd-tab="skills" type="button">武功</button>
                <button data-rd-tab="people" type="button">人物</button>
                <button data-rd-tab="quests" type="button">任务</button>
                <button data-rd-tab="sects" type="button">门派</button>
                <button data-rd-tab="inn" type="button">客栈</button>
                <button data-rd-tab="logs" type="button">日志</button>
            </div>
            <div class="rd-tab-page active" data-rd-page="items">
                <h3>行囊物品</h3>
                ${renderCountList(state.inventory)}
                <h3>配方</h3>
                ${renderObjectList(state.recipes, (name, recipe) => `
                    <div class="rd-card-line">
                        <strong>${escapeHtml(name)}</strong>
                        <span>${escapeHtml(recipe.note || recipe.status || "已掌握")}</span>
                    </div>
                `)}
            </div>
            <div class="rd-tab-page" data-rd-page="skills">
                <h3>武功</h3>
                ${renderObjectList(state.martialArts, (name, skill) => `
                    <div class="rd-card-line">
                        <strong>${escapeHtml(name)}</strong>
                        <span>第${escapeHtml(skill.level || 1)}层 ${escapeHtml(skill.note || "")}</span>
                    </div>
                `)}
                <h3>装备</h3>
                ${renderCountList(state.equipment)}
            </div>
            <div class="rd-tab-page" data-rd-page="people">
                <h3>好感</h3>
                ${renderObjectList(state.affection, (name, value) => `
                    <div class="rd-list-row">
                        <span>${escapeHtml(name)}</span>
                        <strong>${escapeHtml(value)}</strong>
                    </div>
                `)}
                <h3>NPC状态</h3>
                ${renderObjectList(state.npcs, (name, npc) => `
                    <div class="rd-card-line">
                        <strong>${escapeHtml(name)}</strong>
                        <span>${escapeHtml(npc.status || "存在")} ${escapeHtml(npc.note || "")}</span>
                    </div>
                `)}
            </div>
            <div class="rd-tab-page" data-rd-page="quests">
                <h3>任务</h3>
                ${renderObjectList(state.quests, (name, quest) => `
                    <div class="rd-card-line">
                        <strong>${escapeHtml(name)}</strong>
                        <span>${escapeHtml(quest.status || "未知")} · ${escapeHtml(quest.type || "未分类")} ${escapeHtml(quest.note || "")}</span>
                    </div>
                `)}
            </div>
            <div class="rd-tab-page" data-rd-page="sects">
                <h3>门派声望</h3>
                ${renderObjectList(state.sectReputation, (name, value) => `
                    <div class="rd-list-row">
                        <span>${escapeHtml(name)}</span>
                        <strong>${escapeHtml(value)}</strong>
                    </div>
                `)}
            </div>
            <div class="rd-tab-page" data-rd-page="inn">
                <h3>建筑</h3>
                ${renderObjectList(state.buildings, (name, building) => `
                    <div class="rd-card-line">
                        <strong>${escapeHtml(name)}</strong>
                        <span>${escapeHtml(building.status || "已解锁")} ${escapeHtml(building.note || "")}</span>
                    </div>
                `)}
            </div>
            <div class="rd-tab-page" data-rd-page="logs">
                <h3>近事</h3>
                ${renderHistory(state)}
            </div>
        `;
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

    async function applyEventText(text, source = "manual") {
        const events = extractEventCommands(text);

        if (!events.length) {
            console.log(`[${EXTENSION_NAME}] No EVENT commands found.`, { source, text });
            return {
                applied: 0,
                events: [],
            };
        }

        const ctx = getContext();
        const state = getState(ctx);
        let applied = 0;

        for (const event of events) {
            if (applyEvent(state, event)) {
                applied += 1;
            }
        }

        if (applied > 0) {
            await saveState(ctx);
            refreshPanel();
        }

        console.log(`[${EXTENSION_NAME}] EVENT applied.`, {
            source,
            applied,
            events,
            state: clone(state),
        });

        const message = `${applied} 条事件已结算\n\n${summarizeState(state)}`;

        if (window.toastr?.success) {
            window.toastr.success(message, EXTENSION_NAME);
        } else {
            console.log(`[${EXTENSION_NAME}] ${message}`);
        }

        return {
            applied,
            events,
            state,
        };
    }

    async function processRedDustText(text, source = "manual") {
        const events = extractEventCommands(text);
        if (events.length) {
            return applyEventText(text, source);
        }

        const result = await applySystemText(text, source);
        if (result.applied > 0) {
            refreshPanel();
        }
        return result;
    }

    function injectPanelStyle() {
        if (document.getElementById("red-dust-style")) {
            return;
        }

        const style = document.createElement("style");
        style.id = "red-dust-style";
        style.textContent = `
            #red-dust-button {
                position: fixed;
                right: 24px;
                bottom: 88px;
                z-index: 9999;
                border: 1px solid rgba(221, 181, 92, 0.72);
                border-radius: 999px;
                padding: 10px 16px;
                color: #f9e8bd;
                background:
                    radial-gradient(circle at 30% 20%, rgba(255, 238, 176, 0.18), transparent 38%),
                    linear-gradient(135deg, #6f1f1d, #26110f 64%, #0f0b08);
                box-shadow: 0 14px 38px rgba(0, 0, 0, 0.45), inset 0 0 0 1px rgba(255, 255, 255, 0.08);
                font: 600 14px/1.2 serif;
                letter-spacing: 0;
                cursor: pointer;
            }
            #red-dust-button:hover {
                transform: translateY(-1px);
                box-shadow: 0 18px 44px rgba(0, 0, 0, 0.5), 0 0 18px rgba(191, 142, 54, 0.22);
            }
            #red-dust-overlay {
                position: fixed;
                inset: 0;
                z-index: 10000;
                display: none;
                align-items: center;
                justify-content: center;
                padding: 24px;
                background: rgba(10, 8, 6, 0.62);
                backdrop-filter: blur(4px);
            }
            #red-dust-overlay.open {
                display: flex;
            }
            #red-dust-panel {
                width: min(860px, 96vw);
                max-height: min(760px, 92vh);
                overflow: hidden;
                border: 1px solid rgba(217, 179, 105, 0.65);
                border-radius: 8px;
                color: #f2dfb7;
                background:
                    linear-gradient(rgba(34, 22, 17, 0.94), rgba(20, 14, 11, 0.98)),
                    repeating-linear-gradient(90deg, rgba(255,255,255,0.02) 0 1px, transparent 1px 18px);
                box-shadow: 0 28px 90px rgba(0, 0, 0, 0.68), inset 0 0 0 1px rgba(255, 255, 255, 0.05);
            }
            .rd-panel-head {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 16px;
                padding: 22px 24px 16px;
                border-bottom: 1px solid rgba(203, 158, 82, 0.28);
                background: linear-gradient(90deg, rgba(111, 31, 29, 0.45), rgba(80, 56, 28, 0.18));
            }
            .rd-panel-kicker {
                color: #c99a52;
                font-size: 12px;
                letter-spacing: 0;
            }
            .rd-panel-head h2 {
                margin: 4px 0 0;
                color: #fff1c7;
                font: 700 24px/1.2 serif;
                letter-spacing: 0;
            }
            .rd-close {
                width: 34px;
                height: 34px;
                border: 1px solid rgba(217, 179, 105, 0.48);
                border-radius: 50%;
                color: #f4dba2;
                background: rgba(18, 12, 10, 0.72);
                cursor: pointer;
                font-size: 24px;
                line-height: 1;
            }
            .rd-overview {
                display: grid;
                grid-template-columns: repeat(4, minmax(0, 1fr));
                gap: 10px;
                padding: 16px 24px;
            }
            .rd-metric {
                min-height: 64px;
                padding: 10px 12px;
                border: 1px solid rgba(217, 179, 105, 0.26);
                border-radius: 6px;
                background: rgba(255, 240, 197, 0.055);
            }
            .rd-metric span {
                display: block;
                color: #b99561;
                font-size: 12px;
            }
            .rd-metric strong {
                display: block;
                margin-top: 6px;
                color: #fff1c7;
                font-size: 18px;
                font-weight: 700;
                word-break: break-word;
            }
            .rd-tabs {
                display: flex;
                gap: 6px;
                padding: 0 24px 14px;
                overflow-x: auto;
            }
            .rd-tabs button {
                flex: 0 0 auto;
                border: 1px solid rgba(217, 179, 105, 0.32);
                border-radius: 999px;
                padding: 7px 12px;
                color: #d8bd83;
                background: rgba(19, 13, 10, 0.72);
                cursor: pointer;
                font-size: 13px;
            }
            .rd-tabs button.active {
                color: #21140c;
                background: linear-gradient(180deg, #f0d28d, #b98237);
                border-color: rgba(255, 232, 162, 0.75);
            }
            .rd-tab-page {
                display: none;
                max-height: 390px;
                overflow: auto;
                padding: 0 24px 24px;
            }
            .rd-tab-page.active {
                display: block;
            }
            .rd-tab-page h3 {
                margin: 14px 0 10px;
                color: #f0d28d;
                font: 700 15px/1.2 serif;
            }
            .rd-list-row,
            .rd-card-line,
            .rd-history-row,
            .rd-empty {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 14px;
                min-height: 42px;
                padding: 10px 12px;
                border-bottom: 1px solid rgba(217, 179, 105, 0.16);
                background: rgba(255, 244, 218, 0.035);
            }
            .rd-card-line {
                align-items: flex-start;
                flex-direction: column;
            }
            .rd-card-line strong,
            .rd-list-row span,
            .rd-history-row span {
                color: #f4dfad;
            }
            .rd-card-line span,
            .rd-history-row small,
            .rd-empty {
                color: #bda77d;
            }
            .rd-list-row strong {
                color: #fff1c7;
            }
            @media (max-width: 720px) {
                #red-dust-overlay {
                    padding: 12px;
                }
                #red-dust-button {
                    right: 14px;
                    bottom: 72px;
                }
                .rd-overview {
                    grid-template-columns: repeat(2, minmax(0, 1fr));
                    padding: 14px;
                }
                .rd-panel-head,
                .rd-tabs,
                .rd-tab-page {
                    padding-left: 14px;
                    padding-right: 14px;
                }
            }
        `;
        document.head.appendChild(style);
    }

    function refreshPanel() {
        const panel = document.getElementById("red-dust-panel");
        if (!panel) {
            return;
        }

        panel.innerHTML = buildPanelHtml(getState());
        bindPanelEvents();
    }

    function bindPanelEvents() {
        const overlay = document.getElementById("red-dust-overlay");
        const panel = document.getElementById("red-dust-panel");
        if (!overlay || !panel) {
            return;
        }

        panel.querySelector(".rd-close")?.addEventListener("click", () => {
            overlay.classList.remove("open");
        });

        panel.querySelectorAll("[data-rd-tab]").forEach((button) => {
            button.addEventListener("click", () => {
                const tab = button.getAttribute("data-rd-tab");
                panel.querySelectorAll("[data-rd-tab]").forEach((item) => item.classList.toggle("active", item === button));
                panel.querySelectorAll("[data-rd-page]").forEach((page) => {
                    page.classList.toggle("active", page.getAttribute("data-rd-page") === tab);
                });
            });
        });
    }

    function ensurePanel() {
        if (typeof document === "undefined") {
            return;
        }

        injectPanelStyle();

        let button = document.getElementById("red-dust-button");
        if (!button) {
            button = document.createElement("button");
            button.id = "red-dust-button";
            button.type = "button";
            button.textContent = "红尘令";
            document.body.appendChild(button);
        }

        let overlay = document.getElementById("red-dust-overlay");
        if (!overlay) {
            overlay = document.createElement("div");
            overlay.id = "red-dust-overlay";
            overlay.innerHTML = `<div id="red-dust-panel" role="dialog" aria-modal="true"></div>`;
            document.body.appendChild(overlay);

            overlay.addEventListener("click", (event) => {
                if (event.target === overlay) {
                    overlay.classList.remove("open");
                }
            });
        }

        button.onclick = () => {
            refreshPanel();
            overlay.classList.add("open");
        };

        refreshPanel();
    }

    async function handleMessageReceived(firstArg, type) {
        try {
            const text = getMessageText(firstArg);

            console.log(`[${EXTENSION_NAME}] MESSAGE_RECEIVED`, {
                firstArg,
                type,
                text,
            });

            await processRedDustText(text, "MESSAGE_RECEIVED");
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
            ensurePanel();
            document.getElementById("red-dust-overlay")?.classList.add("open");
            return state;
        };

        window.redDustBuildGameStatePrompt = function () {
            const prompt = buildGameStatePrompt();
            console.log(prompt);
            return prompt;
        };

        window.redDustApply = async function (text) {
            return processRedDustText(text, "manual");
        };

        window.redDustApplySystem = async function (text) {
            const result = await applySystemText(text, "manual-system");
            refreshPanel();
            return result;
        };

        window.redDustApplyEvent = async function (text) {
            return applyEventText(text, "manual-event");
        };

        window.redDustResetState = async function () {
            const ctx = getContext();
            ctx.chatMetadata[STATE_KEY] = clone(DEFAULT_STATE);
            await saveState(ctx);
            refreshPanel();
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
            applyEventText,
            processRedDustText,
            buildGameStatePrompt,
            refreshPanel,
        };

        attachDebugApi();
        getState(ctx);
        ensurePanel();

        console.log(`[${EXTENSION_NAME}] Loaded.`, {
            eventName,
            state: clone(ctx.chatMetadata[STATE_KEY]),
        });
    }

    waitForST();
})();
