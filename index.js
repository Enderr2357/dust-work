(function () {

    console.log("[RedDust] Loaded");

    const waitForST = () => {

        if (
            !window.SillyTavern ||
            !window.SillyTavern.getContext
        ) {
            setTimeout(waitForST, 1000);
            return;
        }

        const ctx = window.SillyTavern.getContext();

        console.log(
            "[RedDust] Context Ready",
            ctx
        );

        if (
            !ctx.eventSource ||
            !ctx.event_types
        ) {
            console.error(
                "[RedDust] eventSource not found"
            );
            return;
        }

        const regex =
            /<SYSTEM>([\s\S]*?)<\/SYSTEM>/i;

        ctx.eventSource.on(
            ctx.event_types.MESSAGE_RECEIVED,
            async (message) => {

                try {

                    const text =
                        typeof message === "string"
                            ? message
                            : (
                                message?.mes ||
                                message?.message ||
                                ""
                            );

                    const match =
                        text.match(regex);

                    if (!match) {
                        return;
                    }

                    console.log(
                        "[RedDust] SYSTEM Found:",
                        match[1]
                    );

                    const moneyMatch =
                        match[1].match(
                            /MONEY:([+-]?\d+)/i
                        );

                    if (!moneyMatch) {
                        return;
                    }

                    const delta =
                        parseInt(
                            moneyMatch[1]
                        );

                    if (
                        !ctx.chatMetadata.redDust
                    ) {
                        ctx.chatMetadata.redDust = {
                            money: 0
                        };
                    }

                    ctx.chatMetadata.redDust.money += delta;

                    console.log(
                        "[RedDust] Current Money:",
                        ctx.chatMetadata.redDust.money
                    );

                    if (
                        ctx.saveMetadata
                    ) {
                        await ctx.saveMetadata();
                    }

                    toastr.success(
                        `银两变化 ${delta}
当前银两:
${ctx.chatMetadata.redDust.money}`
                    );

                } catch (err) {

                    console.error(
                        "[RedDust]",
                        err
                    );

                }

            }
        );

        window.redDustShowMoney =
            function () {

                const money =
                    ctx.chatMetadata
                        ?.redDust
                        ?.money || 0;

                console.log(
                    "[RedDust] Money:",
                    money
                );

                alert(
                    "当前银两: " +
                    money
                );
            };

    };

    waitForST();

})();