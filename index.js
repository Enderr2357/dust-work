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
        普通客人: { money: 8, exp: 1 },
        商人: { money: 15, exp: 1 },
        书生: { money: 10, exp: 1 },
        猎户: { money: 10, exp: 1 },
        镖师: { money: 20, exp: 2 },
        江湖客: { money: 25, exp: 2 },
        贵客: { money: 50, exp: 3 },
    };
    const FOOD_RULES = {
        米饭: { money: 2, exp: 0 },
        馒头: { money: 2, exp: 0 },
        烧鸡: { money: 6, exp: 0 },
        牛肉: { money: 8, exp: 1 },
        清茶: { money: 3, exp: 0 },
        黄酒: { money: 5, exp: 0 },
        女儿红: { money: 12, exp: 1 },
    };
    const INN_LEVEL_EXP = {
        1: 120,
        2: 260,
        3: 520,
        4: 900,
        5: 1400,
        6: 2100,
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
    const ITEM_PRICES = {
        食材: 2,
        药材: 8,
        止血散: 12,
        烧鸡: 4,
        牛肉: 5,
        清茶: 2,
        黄酒: 3,
        女儿红: 8,
    };
    const RENOVATION_RULES = {
        修缮大堂: { cost: 80, exp: 20 },
        添置客房: { cost: 120, exp: 30 },
        扩建后厨: { cost: 150, exp: 35 },
        修建马厩: { cost: 180, exp: 40 },
        情报阁: { cost: 240, exp: 60, building: "情报阁" },
    };
    const STAFF_RULES = {
        伙计: { wage: 12, exp: 2 },
        厨子: { wage: 25, exp: 4 },
        账房: { wage: 30, exp: 5 },
        护院: { wage: 35, exp: 5 },
        探子: { wage: 40, exp: 6 },
    };
    const INTEL_RULES = {
        普通消息: { cost: 10, points: 1 },
        门派消息: { cost: 30, points: 2 },
        江湖秘闻: { cost: 80, points: 5 },
        NPC线索: { cost: 50, points: 3 },
    };
    const WEATHER_FLOW = {
        晴: ["晴", "阴", "小雨"],
        阴: ["晴", "小雨", "大雨"],
        小雨: ["阴", "大雨", "晴"],
        大雨: ["小雨", "雷暴", "阴"],
        暴雪: ["阴", "晴", "暴雪"],
        沙尘: ["晴", "阴", "沙尘"],
        雷暴: ["大雨", "阴", "小雨"],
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
        "BUY_ITEM",
        "SELL_ITEM",
        "RENOVATE",
        "HIRE_STAFF",
        "FIRE_STAFF",
        "BUY_INTEL",
        "BOUNTY_POST",
        "BOUNTY_COMPLETE",
        "RANDOM_VISITOR",
        "WORLD_EVENT",
        "QUEST_OBJECTIVE",
        "EQUIP_GAIN",
        "EQUIP_LOSE",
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
        staff: {},
        intel: {},
        bounties: {},
        world: {
            lastTickDay: 1,
            tension: 0,
            rumors: [],
            events: [],
        },
        affection: {},
        quests: {},
        sectReputation: {},
        npcs: {},
        guestSeq: 0,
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

    function spendMoney(state, amount, reason, command) {
        const cost = Math.max(0, amount);
        if (state.money < cost) {
            pushHistory(state, command, `${reason}银两不足:${state.money}/${cost}`);
            return false;
        }

        state.money -= cost;
        pushHistory(state, command, `${reason}:银两-${cost}`);
        return true;
    }

    function getInnLevelRequirement(level) {
        return INN_LEVEL_EXP[level] || Math.round(2100 * Math.pow(1.65, Math.max(0, level - 6)));
    }

    function tryLevelUpInn(state, command) {
        const currentLevel = Math.max(1, state.inn.level || 1);
        const requiredExp = getInnLevelRequirement(currentLevel);

        if ((state.inn.exp || 0) < requiredExp) {
            pushHistory(state, command, `客栈升级条件不足:EXP ${state.inn.exp || 0}/${requiredExp}`);
            return false;
        }

        state.inn.exp -= requiredExp;
        state.inn.level = currentLevel + 1;
        pushHistory(state, command, `客栈等级=${state.inn.level},消耗经验${requiredExp}`);
        return true;
    }

    function addRumor(state, text) {
        if (!text) {
            return;
        }

        state.world.rumors.unshift({
            text,
            at: `${MONTHS[state.time.monthIndex]} 第${state.time.day}日 ${PERIODS[state.time.periodIndex]}`,
        });

        if (state.world.rumors.length > 20) {
            state.world.rumors.splice(20);
        }
    }

    function addWorldEvent(state, title, note = "") {
        if (!title) {
            return;
        }

        state.world.events.unshift({
            title,
            note,
            at: `${MONTHS[state.time.monthIndex]} 第${state.time.day}日 ${PERIODS[state.time.periodIndex]}`,
        });

        if (state.world.events.length > 20) {
            state.world.events.splice(20);
        }
    }

    function chooseByIndex(items, index) {
        if (!items.length) {
            return "";
        }

        return items[Math.abs(index) % items.length];
    }

    function advanceTime(state, amount) {
        let steps = Math.max(0, amount);

        while (steps > 0) {
            state.time.periodIndex += 1;

            if (state.time.periodIndex >= PERIODS.length) {
                state.time.periodIndex = 0;
                state.time.day += 1;
                tickWorldForNewDay(state);
            }

            steps -= 1;
        }
    }

    function tickWorldForNewDay(state) {
        state.world.lastTickDay = state.time.day;
        state.world.tension = clamp((state.world.tension || 0) + ((state.time.day % 3) - 1), 0, 100);

        const weatherOptions = WEATHER_FLOW[state.time.weather] || WEATHER_LIST;
        state.time.weather = chooseByIndex(weatherOptions, state.time.day + state.inn.level + state.world.tension);

        const rumorPool = [
            "天机楼新榜单将在镇口张贴",
            "有镖局队伍昨夜过境",
            "唐门弟子在南街问路",
            "明教行踪近日频繁",
            "山道有劫匪出没",
            "红尘镇药材价格微涨",
        ];
        addRumor(state, chooseByIndex(rumorPool, state.time.day + state.world.tension));

        if (state.time.day % 3 === 0) {
            addWorldEvent(state, "江湖暗流", "镇中传闻门派冲突正在靠近红尘客栈");
        }

        Object.entries(state.npcs).forEach(([name, npc]) => {
            if (npc.temporary && npc.status === "入住") {
                npc.daysStayed = (npc.daysStayed || 0) + 1;
                if (npc.daysStayed >= 2) {
                    npc.status = "离开";
                    npc.updatedAt = new Date().toISOString();
                    pushHistory(state, { raw: `AUTO_NPC_LEAVE:${name}` }, `${name}退房离开`);
                }
            }
        });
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
                state.guestSeq = state.guestSeq || 0;

                for (let i = 0; i < count; i += 1) {
                    state.guestSeq += 1;
                    const guestName = `${guestType}${state.guestSeq}`;
                    state.npcs[guestName] = {
                        status: "入住",
                        note: guestType,
                        temporary: true,
                        updatedAt: new Date().toISOString(),
                    };
                }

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
                    tryLevelUpInn(state, event);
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

            case "BUY_ITEM": {
                const itemName = event.args[0];
                if (!itemName) {
                    return false;
                }

                const count = Math.max(1, toInteger(event.args[1], 1));
                const price = Math.max(0, toInteger(event.args[2], ITEM_PRICES[itemName] || 5));
                const cost = price * count;
                if (!spendMoney(state, cost, `采购${itemName}x${count}`, event)) {
                    return true;
                }

                changeNamedCount(state.inventory, itemName, count);
                state.inn.exp = Math.max(0, state.inn.exp + Math.ceil(count / 2));
                pushHistory(state, event, `入库${itemName}x${count}`);
                return true;
            }

            case "SELL_ITEM": {
                const itemName = event.args[0];
                if (!itemName) {
                    return false;
                }

                const count = Math.max(1, toInteger(event.args[1], 1));
                const price = Math.max(0, toInteger(event.args[2], ITEM_PRICES[itemName] || 5));
                const available = state.inventory[itemName] || 0;
                const sold = Math.min(count, available);
                if (sold <= 0) {
                    pushHistory(state, event, `${itemName}库存不足，未售出`);
                    return true;
                }

                changeNamedCount(state.inventory, itemName, -sold);
                state.money += price * sold;
                pushHistory(state, event, `售出${itemName}x${sold}:银两+${price * sold}`);
                return true;
            }

            case "RENOVATE": {
                const projectName = event.args[0];
                if (!projectName) {
                    return false;
                }

                const rule = RENOVATION_RULES[projectName] || {
                    cost: Math.max(20, toInteger(event.args[1], 50)),
                    exp: Math.max(5, toInteger(event.args[2], 10)),
                    building: projectName,
                };
                if (!spendMoney(state, rule.cost, `装修${projectName}`, event)) {
                    return true;
                }

                state.inn.exp = Math.max(0, state.inn.exp + rule.exp);
                if (rule.building) {
                    state.buildings[rule.building] = {
                        status: "已解锁",
                        note: projectName,
                        updatedAt: new Date().toISOString(),
                    };
                }
                pushHistory(state, event, `装修完成:${projectName},经验+${rule.exp}`);
                return true;
            }

            case "HIRE_STAFF": {
                const role = event.args[0] || "伙计";
                const name = event.args[1] || `${role}${Object.keys(state.staff).length + 1}`;
                const rule = STAFF_RULES[role] || STAFF_RULES.伙计;
                state.staff[name] = {
                    role,
                    wage: Math.max(0, toInteger(event.args[2], rule.wage)),
                    status: "在职",
                    updatedAt: new Date().toISOString(),
                };
                state.inn.exp = Math.max(0, state.inn.exp + rule.exp);
                pushHistory(state, event, `雇佣${role}:${name}`);
                return true;
            }

            case "FIRE_STAFF": {
                const name = event.args[0];
                if (!name) {
                    return false;
                }

                if (state.staff[name]) {
                    state.staff[name].status = "离职";
                    state.staff[name].updatedAt = new Date().toISOString();
                }
                pushHistory(state, event, `解雇:${name}`);
                return true;
            }

            case "BUY_INTEL": {
                const intelType = event.args[0] || "普通消息";
                const topic = event.args[1] || intelType;
                const rule = INTEL_RULES[intelType] || INTEL_RULES.普通消息;
                if (!spendMoney(state, rule.cost, `购买情报:${topic}`, event)) {
                    return true;
                }

                state.points += rule.points;
                state.intel[topic] = {
                    type: intelType,
                    status: "已获得",
                    updatedAt: new Date().toISOString(),
                };
                addRumor(state, topic);
                pushHistory(state, event, `情报入档:${topic},积分+${rule.points}`);
                return true;
            }

            case "BOUNTY_POST": {
                const bountyName = event.args[0];
                if (!bountyName) {
                    return false;
                }

                const reward = Math.max(0, toInteger(event.args[1], 20));
                if (!spendMoney(state, reward, `发布悬赏:${bountyName}`, event)) {
                    return true;
                }

                state.bounties[bountyName] = {
                    reward,
                    status: "悬赏中",
                    note: event.args.slice(2).join(":"),
                    updatedAt: new Date().toISOString(),
                };
                pushHistory(state, event, `悬赏发布:${bountyName}`);
                return true;
            }

            case "BOUNTY_COMPLETE": {
                const bountyName = event.args[0];
                if (!bountyName) {
                    return false;
                }

                state.bounties[bountyName] = {
                    ...(state.bounties[bountyName] || {}),
                    status: "已完成",
                    updatedAt: new Date().toISOString(),
                };
                state.fame += Math.max(1, toInteger(event.args[1], 1));
                pushHistory(state, event, `悬赏完成:${bountyName}`);
                return true;
            }

            case "RANDOM_VISITOR": {
                const guestType = event.args[0] || "江湖客";
                const note = event.args.slice(1).join(":");
                state.guestSeq = state.guestSeq || 0;
                state.guestSeq += 1;
                const guestName = `${guestType}${state.guestSeq}`;
                state.npcs[guestName] = {
                    status: "出现",
                    note,
                    temporary: true,
                    updatedAt: new Date().toISOString(),
                };
                addWorldEvent(state, "来客登门", `${guestName}来到红尘客栈`);
                pushHistory(state, event, `随机访客:${guestName}`);
                return true;
            }

            case "WORLD_EVENT": {
                const title = event.args[0];
                if (!title) {
                    return false;
                }

                const note = event.args.slice(1).join(":");
                addWorldEvent(state, title, note);
                state.world.tension = clamp((state.world.tension || 0) + 5, 0, 100);
                pushHistory(state, event, `世界事件:${title}`);
                return true;
            }

            case "QUEST_OBJECTIVE": {
                const questName = event.args[0];
                const objective = event.args[1];
                const status = event.args[2] || "进行中";
                if (!questName || !objective) {
                    return false;
                }

                const quest = state.quests[questName] || {
                    status: "进行中",
                    type: "未分类",
                    objectives: [],
                };
                const objectives = Array.isArray(quest.objectives) ? quest.objectives : [];
                const existing = objectives.find((item) => item.name === objective);
                if (existing) {
                    existing.status = status;
                } else {
                    objectives.push({ name: objective, status });
                }
                state.quests[questName] = {
                    ...quest,
                    objectives,
                    updatedAt: new Date().toISOString(),
                };
                pushHistory(state, event, `任务目标:${questName}/${objective}=${status}`);
                return true;
            }

            case "EQUIP_GAIN": {
                const equipName = event.args[0];
                if (!equipName) {
                    return false;
                }

                const count = Math.max(1, toInteger(event.args[1], 1));
                changeNamedCount(state.equipment, equipName, count);
                pushHistory(state, event, `获得装备${equipName}x${count}`);
                return true;
            }

            case "EQUIP_LOSE": {
                const equipName = event.args[0];
                if (!equipName) {
                    return false;
                }

                const count = Math.max(1, toInteger(event.args[1], 1));
                const changed = changeNamedCount(state.equipment, equipName, -count);
                pushHistory(state, event, `失去装备${equipName}x${Math.abs(changed)}`);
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
            `客栈经验=${state.inn.exp}/${getInnLevelRequirement(state.inn.level)}`,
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

    function formatLimitedEntries(collection, formatter, limit = 8) {
        const entries = Object.entries(collection || {}).slice(0, limit);
        if (!entries.length) {
            return "无";
        }

        return entries.map(([name, value]) => formatter(name, value)).join("；");
    }

    function buildCompactGameStatePrompt(state = getState()) {
        const activeNpcs = formatLimitedEntries(
            state.npcs,
            (name, npc) => `${name}:${npc.status || "存在"}${npc.note ? `(${npc.note})` : ""}`,
            10
        );
        const activeQuests = formatLimitedEntries(
            state.quests,
            (name, quest) => `${name}:${quest.status || "未知"}${quest.type ? `/${quest.type}` : ""}`,
            8
        );
        const inventory = formatLimitedEntries(state.inventory, (name, count) => `${name}x${count}`, 10);
        const skills = formatLimitedEntries(state.martialArts, (name, skill) => `${name}${skill.level || 1}层`, 6);
        const rumors = (state.world.rumors || [])
            .slice(0, 5)
            .map((rumor) => rumor.text)
            .join("；") || "无";
        const worldEvents = (state.world.events || [])
            .slice(0, 4)
            .map((event) => event.title)
            .join("；") || "无";

        return [
            "[GAME_STATE]",
            `银两=${state.money} 积分=${state.points} 名望=${state.fame}`,
            `客栈=LV${state.inn.level}/EXP${state.inn.exp}/${getInnLevelRequirement(state.inn.level)} 时间=${MONTHS[state.time.monthIndex]}第${state.time.day}日${PERIODS[state.time.periodIndex]} 天气=${state.time.weather}`,
            `库存=${inventory}`,
            `武功=${skills}`,
            `人物=${activeNpcs}`,
            `任务=${activeQuests}`,
            `门派=${formatLimitedEntries(state.sectReputation, (name, value) => `${name}${value}`, 8)}`,
            `传闻=${rumors}`,
            `世界事件=${worldEvents}`,
            "[/GAME_STATE]",
        ].join("\n");
    }

    function buildProtocolPrompt() {
        return [
            "[RED_DUST_EVENT_PROTOCOL]",
            "你负责剧情，插件负责结算。每次回复末尾必须完整输出<EVENT>区块。",
            "只写本轮真实发生的事件；禁止在<EVENT>内写MONEY/POINTS/FAME/INN_EXP等数值字段；禁止解释。",
            "可用事件:",
            "TIME_PASS:普通对话|接待客人|经营行动|调查|江湖事件|大型事件|休息",
            "GUEST_STAY:普通客人|商人|书生|猎户|镖师|江湖客|贵客:数量",
            "SERVE_FOOD:物品名:数量",
            "ITEM_GAIN:物品名:数量 / ITEM_LOSE:物品名:数量",
            "BUY_ITEM:物品名:数量[:单价] / SELL_ITEM:物品名:数量[:单价]",
            "SKILL_GAIN:武功名:层数:说明 / SKILL_LEVEL:武功名:+1",
            "EQUIP_GAIN:装备名:数量 / EQUIP_LOSE:装备名:数量",
            "AFFECTION_EVENT:NPC名:小幅提升|中幅提升|大幅提升|小幅下降|中幅下降|大幅下降|无变化",
            "QUEST_EVENT:任务名:开始|进展|完成|失败:类型[:说明]",
            "QUEST_OBJECTIVE:任务名:目标名:进行中|已完成|失败",
            "NPC_EVENT:NPC名:出现|入住|离开|失踪|死亡[:身份说明]",
            "SECT_EVENT:门派名:小幅提升|中幅提升|大幅提升|小幅下降|敌意增加|无变化",
            "INN_EVENT:经营成长[:经验] / INN_EVENT:升级",
            "RENOVATE:修缮大堂|添置客房|扩建后厨|修建马厩|情报阁",
            "HIRE_STAFF:职位:姓名[:月钱] / FIRE_STAFF:姓名",
            "BUY_INTEL:普通消息|门派消息|江湖秘闻|NPC线索:主题",
            "BOUNTY_POST:悬赏名:赏金[:说明] / BOUNTY_COMPLETE:悬赏名[:名望]",
            "RANDOM_VISITOR:类型[:说明] / WORLD_EVENT:事件名[:说明]",
            "WEATHER_EVENT:天气 / MONTH_EVENT:月份 / RECIPE_GAIN:配方名[:说明] / BUILDING_UNLOCK:建筑名[:说明]",
            "输出格式固定为: 剧情正文\\n\\n<EVENT>\\n事件行\\n</EVENT>",
            "[/RED_DUST_EVENT_PROTOCOL]",
        ].join("\n");
    }

    function updateExtensionPrompt() {
        const ctx = getContext();
        if (!ctx?.setExtensionPrompt) {
            console.warn(`[${EXTENSION_NAME}] setExtensionPrompt is not available.`);
            return false;
        }

        const prompt = `${buildCompactGameStatePrompt()}\n\n${buildProtocolPrompt()}`;
        ctx.setExtensionPrompt(`${EXTENSION_NAME}-state`, prompt, 0, 0, false, 0);
        return true;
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
                ${renderMetric("经验", `${state.inn.exp}/${getInnLevelRequirement(state.inn.level)}`)}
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
                <button data-rd-tab="world" type="button">江湖</button>
                <button data-rd-tab="manage" type="button">管理</button>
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
                        <span>${escapeHtml((quest.objectives || []).map((item) => `${item.name}:${item.status}`).join("；"))}</span>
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
                <h3>雇员</h3>
                ${renderObjectList(state.staff, (name, staff) => `
                    <div class="rd-card-line">
                        <strong>${escapeHtml(name)}</strong>
                        <span>${escapeHtml(staff.role || "雇员")} · ${escapeHtml(staff.status || "在职")} · 月钱${escapeHtml(staff.wage || 0)}</span>
                    </div>
                `)}
                <h3>情报</h3>
                ${renderObjectList(state.intel, (name, intel) => `
                    <div class="rd-card-line">
                        <strong>${escapeHtml(name)}</strong>
                        <span>${escapeHtml(intel.type || "消息")} · ${escapeHtml(intel.status || "已获得")}</span>
                    </div>
                `)}
                <h3>悬赏</h3>
                ${renderObjectList(state.bounties, (name, bounty) => `
                    <div class="rd-card-line">
                        <strong>${escapeHtml(name)}</strong>
                        <span>${escapeHtml(bounty.status || "悬赏中")} · 赏金${escapeHtml(bounty.reward || 0)} ${escapeHtml(bounty.note || "")}</span>
                    </div>
                `)}
            </div>
            <div class="rd-tab-page" data-rd-page="world">
                <h3>江湖传闻</h3>
                ${renderObjectList(state.world.rumors, (_, rumor) => `
                    <div class="rd-card-line">
                        <strong>${escapeHtml(rumor.text || rumor)}</strong>
                        <span>${escapeHtml(rumor.at || "")}</span>
                    </div>
                `)}
                <h3>世界事件</h3>
                ${renderObjectList(state.world.events, (_, event) => `
                    <div class="rd-card-line">
                        <strong>${escapeHtml(event.title || event)}</strong>
                        <span>${escapeHtml(event.note || "")} ${escapeHtml(event.at || "")}</span>
                    </div>
                `)}
            </div>
            <div class="rd-tab-page" data-rd-page="manage">
                <h3>存档工具</h3>
                <div class="rd-actions">
                    <button data-rd-action="refreshPrompt" type="button">刷新注入</button>
                    <button data-rd-action="cleanGuests" type="button">清理离店客</button>
                    <button data-rd-action="exportState" type="button">导出状态</button>
                    <button data-rd-action="importState" type="button">导入状态</button>
                    <button data-rd-action="resetState" type="button">重置状态</button>
                </div>
                <h3>当前注入</h3>
                <pre class="rd-prompt-preview">${escapeHtml(buildCompactGameStatePrompt(state))}</pre>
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
            updateExtensionPrompt();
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
            updateExtensionPrompt();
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
                z-index: 2147483000;
                border: 1px solid rgba(221, 181, 92, 0.72);
                border-radius: 999px;
                padding: 10px 16px;
                min-width: 74px;
                min-height: 40px;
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
                z-index: 2147483001;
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
            .rd-actions {
                display: flex;
                flex-wrap: wrap;
                gap: 8px;
                margin: 8px 0 14px;
            }
            .rd-actions button {
                border: 1px solid rgba(217, 179, 105, 0.36);
                border-radius: 6px;
                padding: 8px 10px;
                color: #f4dfad;
                background: rgba(111, 31, 29, 0.42);
                cursor: pointer;
            }
            .rd-actions button:hover {
                background: rgba(153, 55, 44, 0.5);
            }
            .rd-prompt-preview {
                max-height: 180px;
                overflow: auto;
                padding: 12px;
                border: 1px solid rgba(217, 179, 105, 0.22);
                border-radius: 6px;
                color: #d9c293;
                background: rgba(0, 0, 0, 0.24);
                white-space: pre-wrap;
                font-size: 12px;
            }
            @media (max-width: 720px) {
                #red-dust-overlay {
                    padding: calc(10px + env(safe-area-inset-top, 0px)) 10px calc(10px + env(safe-area-inset-bottom, 0px));
                }
                #red-dust-button {
                    top: calc(12px + env(safe-area-inset-top, 0px));
                    right: calc(12px + env(safe-area-inset-right, 0px));
                    bottom: auto;
                    padding: 9px 13px;
                    min-width: 68px;
                    min-height: 38px;
                    font-size: 13px;
                }
                #red-dust-panel {
                    width: 100%;
                    max-height: calc(100dvh - 20px - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px));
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

        panel.querySelectorAll("[data-rd-action]").forEach((button) => {
            button.addEventListener("click", async () => {
                await handlePanelAction(button.getAttribute("data-rd-action"));
            });
        });
    }

    async function handlePanelAction(action) {
        const ctx = getContext();
        const state = getState(ctx);

        if (action === "refreshPrompt") {
            updateExtensionPrompt();
            window.toastr?.success?.("已刷新红尘状态注入", EXTENSION_NAME);
            refreshPanel();
            return;
        }

        if (action === "cleanGuests") {
            let removed = 0;
            Object.entries(state.npcs).forEach(([name, npc]) => {
                if (npc.temporary && ["离开", "死亡", "失踪"].includes(npc.status)) {
                    delete state.npcs[name];
                    removed += 1;
                }
            });
            pushHistory(state, { raw: "UI_CLEAN_GUESTS" }, `清理离店临时客${removed}人`);
            await saveState(ctx);
            updateExtensionPrompt();
            refreshPanel();
            return;
        }

        if (action === "exportState") {
            const text = JSON.stringify(state, null, 2);
            navigator.clipboard?.writeText?.(text);
            console.log(`[${EXTENSION_NAME}] Exported state:`, clone(state));
            window.toastr?.success?.("状态已输出到控制台，并尝试复制到剪贴板", EXTENSION_NAME);
            return;
        }

        if (action === "importState") {
            const text = prompt("粘贴 redDust 状态 JSON");
            if (!text) {
                return;
            }

            try {
                ctx.chatMetadata[STATE_KEY] = mergeDefaults(JSON.parse(text), DEFAULT_STATE);
                await saveState(ctx);
                updateExtensionPrompt();
                refreshPanel();
                window.toastr?.success?.("状态导入完成", EXTENSION_NAME);
            } catch (err) {
                console.error(`[${EXTENSION_NAME}] Import failed.`, err);
                window.toastr?.error?.("状态 JSON 无法解析", EXTENSION_NAME);
            }
            return;
        }

        if (action === "resetState") {
            if (!confirm("确定重置红尘客栈状态？")) {
                return;
            }

            ctx.chatMetadata[STATE_KEY] = clone(DEFAULT_STATE);
            await saveState(ctx);
            updateExtensionPrompt();
            refreshPanel();
        }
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

        window.redDustBuildCompactPrompt = function () {
            const prompt = `${buildCompactGameStatePrompt()}\n\n${buildProtocolPrompt()}`;
            console.log(prompt);
            return prompt;
        };

        window.redDustRefreshPrompt = function () {
            return updateExtensionPrompt();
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
            updateExtensionPrompt();
            refreshPanel();
            console.log(`[${EXTENSION_NAME}] State reset.`);
            return ctx.chatMetadata[STATE_KEY];
        };

        window.redDustTickWorld = async function () {
            const ctx = getContext();
            const state = getState(ctx);
            tickWorldForNewDay(state);
            await saveState(ctx);
            updateExtensionPrompt();
            refreshPanel();
            return state;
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
            buildCompactGameStatePrompt,
            buildProtocolPrompt,
            updateExtensionPrompt,
            refreshPanel,
        };

        attachDebugApi();
        getState(ctx);
        ensurePanel();
        updateExtensionPrompt();

        console.log(`[${EXTENSION_NAME}] Loaded.`, {
            eventName,
            state: clone(ctx.chatMetadata[STATE_KEY]),
        });
    }

    waitForST();
})();
