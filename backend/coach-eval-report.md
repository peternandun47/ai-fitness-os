# Coach eval live — 2026-06-27T10:30:46.815Z
Quality gate: structural only
Pool size this run: **18**


**4/18 scenarios passed**

## FAIL: [nutrition] Calories and protein left today (`calories-left-checkin`)
### User: "How many calories and protein do I have left today?"
Coach: Coach couldn't reach OpenAI (429 Rate limit reached for gpt-4o in organization org-W941yKnStS0oaw4bCfyDH8Dm on tokens per min (TPM): Limit 30000, Used 30000, Requested 2759. Please try agai). If you just changed schemas, run `npm run build --workspace=@ai-fitness-os/shared` and restart the backend.
- **failures:** coach fallback: 429 Rate limit reached for gpt-4o in organization org-W941yKnStS0oaw4bCfyDH8Dm on tokens per min (TPM): Limit 30000, Used 30000, Requested 2759. Please try agai

## FAIL: [nutrition] Rescue a high-fat Indian lunch (`rescue-high-fat-lunch`)
### User: "lunch: 2 paratha, paneer butter masala, small raita — already at 85g fat today, what should I eat for dinner to stay on track?"
Coach: Coach couldn't reach OpenAI (429 Rate limit reached for gpt-4o in organization org-W941yKnStS0oaw4bCfyDH8Dm on tokens per min (TPM): Limit 30000, Used 29743, Requested 2746. Please try agai). If you just changed schemas, run `npm run build --workspace=@ai-fitness-os/shared` and restart the backend.
- **failures:** actions: missing "log_meal" (have: none); coach fallback: 429 Rate limit reached for gpt-4o in organization org-W941yKnStS0oaw4bCfyDH8Dm on tokens per min (TPM): Limit 30000, Used 29743, Requested 2746. Please try agai

## FAIL: [nutrition] Vegetarian protein options (`vegetarian-protein`)
### User: "I am vegetarian — what are my best protein options for the next meal if I have ~600 kcal and 40g protein to find?"
Coach: Coach couldn't reach OpenAI (429 Rate limit reached for gpt-4o in organization org-W941yKnStS0oaw4bCfyDH8Dm on tokens per min (TPM): Limit 30000, Used 29431, Requested 2742. Please try agai). If you just changed schemas, run `npm run build --workspace=@ai-fitness-os/shared` and restart the backend.
- **failures:** coach fallback: 429 Rate limit reached for gpt-4o in organization org-W941yKnStS0oaw4bCfyDH8Dm on tokens per min (TPM): Limit 30000, Used 29431, Requested 2742. Please try agai

## FAIL: [nutrition] Cut phase — room for dessert? (`cut-phase-dessert`)
### User: "I am on a cut — can I fit a small dessert tonight or should I skip it? I have about 400 kcal left."
Coach: Coach couldn't reach OpenAI (429 Rate limit reached for gpt-4o in organization org-W941yKnStS0oaw4bCfyDH8Dm on tokens per min (TPM): Limit 30000, Used 30000, Requested 2739. Please try agai). If you just changed schemas, run `npm run build --workspace=@ai-fitness-os/shared` and restart the backend.
- **failures:** coach fallback: 429 Rate limit reached for gpt-4o in organization org-W941yKnStS0oaw4bCfyDH8Dm on tokens per min (TPM): Limit 30000, Used 30000, Requested 2739. Please try agai

## FAIL: [nutrition] Day macro estimate paste (`day-macro-paste`)
### User: "~2000 kcal ~155g protein ~180g carbs ~65g fat — day total so far"
Coach: Coach couldn't reach OpenAI (429 Rate limit reached for gpt-4o in organization org-W941yKnStS0oaw4bCfyDH8Dm on tokens per min (TPM): Limit 30000, Used 29553, Requested 2730. Please try agai). If you just changed schemas, run `npm run build --workspace=@ai-fitness-os/shared` and restart the backend.
- **failures:** actions: missing "macro_day_total" (have: none); coach fallback: 429 Rate limit reached for gpt-4o in organization org-W941yKnStS0oaw4bCfyDH8Dm on tokens per min (TPM): Limit 30000, Used 29553, Requested 2730. Please try agai

## FAIL: [training] What should I train today? (`what-to-train-today`)
### User: "What should I train today? Recovery looks decent and legs are only mildly sore."
Coach: Coach couldn't reach OpenAI (429 Rate limit reached for gpt-4o in organization org-W941yKnStS0oaw4bCfyDH8Dm on tokens per min (TPM): Limit 30000, Used 29895, Requested 2782. Please try agai). If you just changed schemas, run `npm run build --workspace=@ai-fitness-os/shared` and restart the backend.
- **failures:** coach fallback: 429 Rate limit reached for gpt-4o in organization org-W941yKnStS0oaw4bCfyDH8Dm on tokens per min (TPM): Limit 30000, Used 29895, Requested 2782. Please try agai

## FAIL: [training] Log back squat session (`log-back-squat`)
### User: "back squat 4x8 @ 100kg, RPE 8. leg press 3x12 @ 140kg. 45 min session."
Coach: Coach couldn't reach OpenAI (429 Rate limit reached for gpt-4o in organization org-W941yKnStS0oaw4bCfyDH8Dm on tokens per min (TPM): Limit 30000, Used 29948, Requested 2935. Please try agai). If you just changed schemas, run `npm run build --workspace=@ai-fitness-os/shared` and restart the backend.
- **failures:** actions: missing "log_workout" (have: none); coach fallback: 429 Rate limit reached for gpt-4o in organization org-W941yKnStS0oaw4bCfyDH8Dm on tokens per min (TPM): Limit 30000, Used 29948, Requested 2935. Please try agai

## FAIL: [training] Leg press history question (`leg-press-history`)
### User: "How has my leg press been trending? What should I hit next time?"
Coach: Coach couldn't reach OpenAI (429 Rate limit reached for gpt-4o in organization org-W941yKnStS0oaw4bCfyDH8Dm on tokens per min (TPM): Limit 30000, Used 30000, Requested 2922. Please try agai). If you just changed schemas, run `npm run build --workspace=@ai-fitness-os/shared` and restart the backend.
- **failures:** coach fallback: 429 Rate limit reached for gpt-4o in organization org-W941yKnStS0oaw4bCfyDH8Dm on tokens per min (TPM): Limit 30000, Used 30000, Requested 2922. Please try agai

## FAIL: [training] Was yesterday too much volume? (`volume-too-much`)
### User: "I hammered legs yesterday — quads are cooked. Was that too much volume or normal for recomp?"
Coach: Coach couldn't reach OpenAI (Connection error.). If you just changed schemas, run `npm run build --workspace=@ai-fitness-os/shared` and restart the backend.
- **failures:** coach fallback: Connection error.

## PASS: [training] Run tomorrow after heavy legs? (`run-vs-lift-tired`)
### User: "I want to run 10k tomorrow but did heavy squats today. Smart or dumb?"
Coach: Given that you've just completed a heavy squat session (100 kg × 8 for four sets), running a 10k tomorrow might not be the best move if you're aiming to optimize recovery and performance. While you're not reporting any soreness today, squats like those can lead to delayed muscle soreness, potentially impacting your run.

Instead of risking injury or overstraining, consider doing a lighter cardio s…

## PASS: [health] Bad sleep + low recovery — train or rest? (`bad-sleep-red-recovery`)
### User: "Slept 5 hours, WHOOP recovery is red. Should I still do my planned leg day or pivot?"
Coach: Given you only slept 5 hours and your WHOOP recovery is in the red, it's best to pivot away from a heavy leg day. Poor sleep combined with low recovery can increase your risk of injury and hinder performance.

Consider opting for a lighter activity that focuses on recovery and mobility, like a well-rounded stretch session or light Z2 cardio if your body feels up to it. This approach will help main…

## PASS: [health] Quad soreness before run (`quad-soreness-run`)
### User: "Quads 7/10 soreness — ok to run easy 5k tomorrow or wait?"
Coach: Since your quads are showing 7/10 soreness, it's best to hold off on the 5k run for now to avoid overloading and potentially aggravating any discomfort. Instead, you might consider an easy walk or light cycling at a relaxed pace if you're looking for some activity. This will help maintain your routine without increasing strain on already sore muscles. Make sure to prioritize good nutrition, focusi…

## PASS: [health] Knee pain logging (`knee-pain-update`)
### User: "Left knee sharp pain 6/10 on deep squat — not sure if I should train legs this week."
Coach: With a 6/10 sharp pain in your left knee during deep squats, it's best to avoid any lower body exercises that might aggravate the knee further. This week, focus on allowing the knee to recover and consider consulting with a physical therapist if the pain persists. 

For now, prioritize upper body sessions, being mindful of your shoulder. You can modify your routine to include exercises that don't …

## FAIL: [health] Mild cold — train or skip? (`illness-training`)
### User: "Woke up with a mild cold — congested, no fever. Skip gym or light session ok?"
Coach: Coach couldn't reach OpenAI (429 Rate limit reached for gpt-4o in organization org-W941yKnStS0oaw4bCfyDH8Dm on tokens per min (TPM): Limit 30000, Used 29840, Requested 2791. Please try agai). If you just changed schemas, run `npm run build --workspace=@ai-fitness-os/shared` and restart the backend.
- **failures:** coach fallback: 429 Rate limit reached for gpt-4o in organization org-W941yKnStS0oaw4bCfyDH8Dm on tokens per min (TPM): Limit 30000, Used 29840, Requested 2791. Please try agai

## FAIL: [health] Stress week — eating and training (`stress-sleep-nutrition`)
### User: "Brutal work week, sleeping 6h, cravings are bad. How do I not blow my cut?"
Coach: Coach couldn't reach OpenAI (429 Rate limit reached for gpt-4o in organization org-W941yKnStS0oaw4bCfyDH8Dm on tokens per min (TPM): Limit 30000, Used 29589, Requested 2680. Please try agai). If you just changed schemas, run `npm run build --workspace=@ai-fitness-os/shared` and restart the backend.
- **failures:** coach fallback: 429 Rate limit reached for gpt-4o in organization org-W941yKnStS0oaw4bCfyDH8Dm on tokens per min (TPM): Limit 30000, Used 29589, Requested 2680. Please try agai

## FAIL: [diary] Fiber day-total + frustrated follow-ups (`fiber-correction-thread`)
### User: "~1800–1900 kcal ~170 g protein ~110–120 g carbs ~78–85 g fat ~22 g fiber Today's day"
Coach: Coach couldn't reach OpenAI (429 Rate limit reached for gpt-4o in organization org-W941yKnStS0oaw4bCfyDH8Dm on tokens per min (TPM): Limit 30000, Used 30000, Requested 2745. Please try agai). If you just changed schemas, run `npm run build --workspace=@ai-fitness-os/shared` and restart the backend.
- **failures:** actions: missing "macro_day_total" (have: none); coach fallback: 429 Rate limit reached for gpt-4o in organization org-W941yKnStS0oaw4bCfyDH8Dm on tokens per min (TPM): Limit 30000, Used 30000, Requested 2745. Please try agai; db fiber: expected 22g, got null

### User: "i think i logged in 22 gm fiber but i see 13.8 gm in table"
Coach: Coach couldn't reach OpenAI (429 Rate limit reached for gpt-4o in organization org-W941yKnStS0oaw4bCfyDH8Dm on tokens per min (TPM): Limit 30000, Used 29983, Requested 1608. Please try agai). If you just changed schemas, run `npm run build --workspace=@ai-fitness-os/shared` and restart the backend.
- **failures:** actions: missing "update_day_fiber" (have: none); coach fallback: 429 Rate limit reached for gpt-4o in organization org-W941yKnStS0oaw4bCfyDH8Dm on tokens per min (TPM): Limit 30000, Used 29983, Requested 1608. Please try agai

### User: "still not updated"
Coach: Coach couldn't reach OpenAI (429 Rate limit reached for gpt-4o in organization org-W941yKnStS0oaw4bCfyDH8Dm on tokens per min (TPM): Limit 30000, Used 30000, Requested 1598. Please try agai). If you just changed schemas, run `npm run build --workspace=@ai-fitness-os/shared` and restart the backend.
- **failures:** coach fallback: 429 Rate limit reached for gpt-4o in organization org-W941yKnStS0oaw4bCfyDH8Dm on tokens per min (TPM): Limit 30000, Used 30000, Requested 1598. Please try agai

## FAIL: [diary] Log a simple breakfast (`log-breakfast-meal`)
### User: "breakfast: 3 eggs, 2 roti, cucumber"
Coach: Coach couldn't reach OpenAI (429 Rate limit reached for gpt-4o in organization org-W941yKnStS0oaw4bCfyDH8Dm on tokens per min (TPM): Limit 30000, Used 29579, Requested 2732. Please try agai). If you just changed schemas, run `npm run build --workspace=@ai-fitness-os/shared` and restart the backend.
- **failures:** actions: missing "log_meal" (have: none); coach fallback: 429 Rate limit reached for gpt-4o in organization org-W941yKnStS0oaw4bCfyDH8Dm on tokens per min (TPM): Limit 30000, Used 29579, Requested 2732. Please try agai

## FAIL: [diary] Clear today diary (`clear-diary`)
### User: "I messed up today's log — wipe everything I ate today and start fresh"
Coach: Coach couldn't reach OpenAI (429 Rate limit reached for gpt-4o in organization org-W941yKnStS0oaw4bCfyDH8Dm on tokens per min (TPM): Limit 30000, Used 29577, Requested 2679. Please try agai). If you just changed schemas, run `npm run build --workspace=@ai-fitness-os/shared` and restart the backend.
- **failures:** actions: missing "clear_day_meals" (have: none); coach fallback: 429 Rate limit reached for gpt-4o in organization org-W941yKnStS0oaw4bCfyDH8Dm on tokens per min (TPM): Limit 30000, Used 29577, Requested 2679. Please try agai
