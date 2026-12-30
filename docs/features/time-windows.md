# Time Windows

The **Weekly Activity**, **Platforms**, and **Leaderboard** cards share these settings. **Month**, **Year**, and **All Time** need Gaming Status 2026.12.13 or later, which reads them from its permanent [play history](https://adamjthompson.github.io/Gaming-Status/reference/play-history/).

| Time Window | Rolling on | Rolling off | Weekly Activity's bars |
| --- | --- | --- | --- |
| **Week** | Past 7 days | Since Sunday | One per day |
| **Month** | Past 4 weeks | Since the 1st | One per week |
| **Year** | Past 12 months, including this one | Since January 1 | One per month |
| **All Time** | Everything | Everything | One per month, or one per year after 36 months |

* **Range Picker:** a viewer's choice changes only their own screen, and the card goes back to its **Time Window** when the page is reloaded. **Rolling** applies to every button except **All**. The Leaderboard's **Steam Games: Total Playtime** has no time window, so it doesn't show the buttons.
* **Period Arrows:** each arrow moves by one week, month, or year, or by 4 weeks or 12 months with **Rolling** on. Select the dates between the arrows to return to the current period. Earlier periods come from the play history, so they don't include friends' players. The arrows aren't shown on **All Time** or on the public page, and need Gaming Status 2026.12.13 or later.
* **Weeks in a rolling month** are 7-day blocks that end today, so they don't start on Sunday. In a calendar month, the first and last weeks can be shorter than 7 days.
* **Older cards keep what they show.** In YAML, `window: rolling` and `window: calendar` still work, and mean a week with **Rolling** on or off. Without a `rolling` line, `window: month` and `window: year` are calendar ones.
* **Older play may be missing:** the play history starts when you first install a Gaming Status version that has it. On **All Time**, the Platforms card and the Leaderboard's hours and sessions use the sensors' lifetime totals, which go back further.
* **Friends' players** have no play history on your Home Assistant, so the longer windows leave them out. The Leaderboard's hours and sessions on **All Time** still include them.

![Weekly Activity card with range buttons and arrows](../images/weekly-year.png)
