/// <reference path="../pb_data/types.d.ts" />

// ─── Step Completion Report Generator ────────────────────────────────────
// POST /api/reports/step-completion
//   Body: { tierId: string }
//   Auth: required (logged-in user)
//   Flow: gather data → OpenAI → HTML → WeasyPrint → pdfunite → pm_card_attachments
//   Returns: { attachmentId: string }
// ─────────────────────────────────────────────────────────────────────────

routerAdd("POST", "/api/reports/step-completion", (c) => {
    var authRecord = c.get("authRecord")
    if (!authRecord) {
        throw new UnauthorizedError("Authentication required")
    }

    var body = $apis.requestInfo(c).data
    var tierId = "" + (body.tierId || "")
    if (!tierId) {
        throw new BadRequestError("tierId is required")
    }

    // ── 1. Fetch OpenAI API key + theme color ──
    var apiKey = ""
    var primaryColor = "#6b21a8"
    try {
        var settingsRecords = $app.dao().findRecordsByFilter("settings", "1=1", "", 1, 0)
        if (settingsRecords.length > 0) {
            apiKey = "" + (settingsRecords[0].get("openai_api_key") || "")
            var themeRaw = settingsRecords[0].get("theme")
            var themeObj = {}
            try {
                var ts = ""
                if (typeof themeRaw === "string") {
                    ts = themeRaw
                } else if (themeRaw && typeof themeRaw === "object") {
                    var arr = JSON.parse(JSON.stringify(themeRaw))
                    if (Array.isArray(arr) && arr.length > 0 && typeof arr[0] === "number") {
                        ts = String.fromCharCode.apply(null, arr)
                    } else {
                        ts = JSON.stringify(themeRaw)
                    }
                }
                themeObj = JSON.parse(ts || "{}")
            } catch (e) {}
            if (themeObj.headerBg) primaryColor = "" + themeObj.headerBg
        }
    } catch (err) {
        $app.logger().error("StepReport: failed to read settings", "error", "" + err)
    }
    if (!apiKey) {
        throw new BadRequestError("OpenAI API key is not configured in Settings.")
    }

    // ── 2. Fetch tier ──
    var tier = null
    try {
        tier = $app.dao().findRecordById("tiers", tierId)
    } catch (err) {
        throw new BadRequestError("Tier not found: " + tierId)
    }

    var projectId = "" + (tier.get("project") || "")
    if (!projectId) {
        throw new BadRequestError("Tier has no project linked")
    }

    // ── 3. Fetch project ──
    var project = null
    try {
        project = $app.dao().findRecordById("projects", projectId)
    } catch (err) {
        throw new BadRequestError("Project not found: " + projectId)
    }

    // ── 4. Fetch cost types ──
    var costTypes = []
    try {
        costTypes = $app.dao().findRecordsByFilter("cost_types", "1=1", "", 100, 0)
    } catch (err) { /* non-fatal */ }
    var costTypeMap = {}
    for (var ct = 0; ct < costTypes.length; ct++) {
        costTypeMap["" + costTypes[ct].getId()] = "" + (costTypes[ct].get("name_es") || costTypes[ct].get("name") || "Desconocido")
    }

    // ── 5. Fetch members ──
    var memberNames = []
    try {
        var metaRecords = $app.dao().findRecordsByFilter(
            "pm_gm_metadata",
            'gm_tier = "' + tierId + '"',
            "", 10, 0
        )
        if (metaRecords.length > 0) {
            var membersRaw = metaRecords[0].get("members")
            var memberIds = []
            try { memberIds = JSON.parse(goJsonToStr(membersRaw) || "[]") }
            catch (e) { memberIds = [] }
            if (!Array.isArray(memberIds)) memberIds = []
            for (var mi = 0; mi < memberIds.length; mi++) {
                try {
                    var user = $app.dao().findRecordById("users", memberIds[mi])
                    var name = "" + (user.get("name") || user.get("username") || user.get("email") || "Desconocido")
                    memberNames.push(name)
                } catch (e) { /* skip */ }
            }
        }
    } catch (err) { /* non-fatal */ }

    // ── 6. Fetch discussions ──
    var discussionText = ""
    try {
        var threads = $app.dao().findRecordsByFilter(
            "pm_threads",
            'gm_tier = "' + tierId + '"',
            "", 10, 0
        )
        var threadIds = []
        for (var ti = 0; ti < threads.length; ti++) {
            threadIds.push(threads[ti].getId())
        }
        if (threadIds.length > 0) {
            var threadFilter = threadIds.map(function(id) { return 'thread = "' + id + '"' }).join(" || ")
            var comments = $app.dao().findRecordsByFilter(
                "pm_card_comments",
                threadFilter,
                "-created", 50, 0
            )
            var commentTexts = []
            for (var ci = 0; ci < comments.length; ci++) {
                var content = "" + (comments[ci].get("content") || "")
                if (content) {
                    content = content.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()
                    if (content.length > 200) content = content.substring(0, 200) + "..."
                    commentTexts.push(content)
                }
            }
            discussionText = commentTexts.join("\n")
        }
    } catch (err) {
        $app.logger().warn("StepReport: discussions fetch failed", "error", "" + err)
    }

    // ── 7. Fetch FM monetary transactions ──
    // Build wallet-category maps: ID → name, ID → cost_type
    var walletCatMap = {}
    var walletCatCostTypeMap = {}
    try {
        var walletCats = $app.dao().findRecordsByFilter("fm_wallet_categories", "1=1", "", 200, 0)
        for (var wci = 0; wci < walletCats.length; wci++) {
            walletCatMap["" + walletCats[wci].getId()] = "" + (walletCats[wci].get("name") || "")
            walletCatCostTypeMap["" + walletCats[wci].getId()] = "" + (walletCats[wci].get("cost_type") || "")
        }
    } catch (err) { /* non-fatal */ }

    var transactions = []
    try {
        var txRecords = $app.dao().findRecordsByFilter(
            "fm_transactions",
            'gm_tier = "' + tierId + '" && type = "expense"',
            "-date,-created", 200, 0
        )
        for (var txi = 0; txi < txRecords.length; txi++) {
            var tx = txRecords[txi]
            var catId = "" + (tx.get("category") || "")
            var txCreatedById = "" + (tx.get("created_by") || "")
            var txUserName = ""
            if (txCreatedById) {
                try {
                    var txUser = $app.dao().findRecordById("users", txCreatedById)
                    txUserName = "" + (txUser.get("name") || txUser.get("username") || "")
                } catch (e) { /* skip */ }
            }
            transactions.push({
                date: "" + (tx.get("date") || tx.get("created") || ""),
                amount: Number(tx.get("amount")) || 0,
                categoryName: walletCatMap[catId] || "",
                costTypeId: walletCatCostTypeMap[catId] || "",
                user: txUserName,
                description: "" + (tx.get("description") || "")
            })
        }
    } catch (err) { /* non-fatal */ }

    // ── 7b. Fetch FM income (sales) transactions ──
    var salesTransactions = []
    try {
        var salesRecords = $app.dao().findRecordsByFilter(
            "fm_transactions",
            'gm_tier = "' + tierId + '" && type = "income"',
            "-date,-created", 200, 0
        )
        for (var si = 0; si < salesRecords.length; si++) {
            var stx = salesRecords[si]
            var sCatId = "" + (stx.get("category") || "")
            var sCreatedById = "" + (stx.get("created_by") || "")
            var sUserName = ""
            if (sCreatedById) {
                try {
                    var sUser = $app.dao().findRecordById("users", sCreatedById)
                    sUserName = "" + (sUser.get("name") || sUser.get("username") || "")
                } catch (e) { /* skip */ }
            }
            salesTransactions.push({
                date: "" + (stx.get("date") || stx.get("created") || ""),
                amount: Math.abs(Number(stx.get("amount")) || 0),
                categoryName: walletCatMap[sCatId] || "",
                description: "" + (stx.get("description") || ""),
                user: sUserName
            })
        }
    } catch (err) { /* non-fatal */ }

    var salesTotalAmount = 0
    for (var sti = 0; sti < salesTransactions.length; sti++) salesTotalAmount += salesTransactions[sti].amount

    var salesNotes = "" + (tier.get("sales_notes") || "")

    // ── 7c. Fetch FM labor logs ──
    var laborLogs = []
    try {
        var laborRecords = $app.dao().findRecordsByFilter(
            "fm_labor_logs",
            'tier = "' + tierId + '"',
            "-date,-created", 200, 0
        )
        for (var lli = 0; lli < laborRecords.length; lli++) {
            var ll = laborRecords[lli]
            var llCreatedById = "" + (ll.get("created_by") || "")
            var llUserName = ""
            if (llCreatedById) {
                try {
                    var llUser = $app.dao().findRecordById("users", llCreatedById)
                    llUserName = "" + (llUser.get("name") || llUser.get("username") || "")
                } catch (e) { /* skip */ }
            }
            var llDonorId = "" + (ll.get("donor") || "")
            var llDonorName = ""
            if (llDonorId) {
                try {
                    var llDonor = $app.dao().findRecordById("gm_donors", llDonorId)
                    llDonorName = "" + (llDonor.get("name") || "")
                } catch (e) { /* skip */ }
            }
            laborLogs.push({
                date: "" + (ll.get("date") || ll.get("created") || ""),
                type: "" + (ll.get("type") || ""),
                people: Number(ll.get("people")) || 0,
                hours: Number(ll.get("hours")) || 0,
                rate: Number(ll.get("rate")) || 0,
                user: llUserName,
                donor: llDonorName
            })
        }
    } catch (err) { /* non-fatal */ }

    // ── 8. Fetch photos (for gallery annex) ──
    var pbBaseUrl = "http://127.0.0.1:8090"
    var photoUrls = []
    try {
        var photos = $app.dao().findRecordsByFilter(
            "photos",
            'tier = "' + tierId + '"',
            "order,created", 50, 0
        )
        for (var pi = 0; pi < photos.length; pi++) {
            var pRec = photos[pi]
            var imageFile = "" + (pRec.get("image") || "")
            if (imageFile) {
                var photoUrl = pbBaseUrl + "/api/files/" + pRec.collection().name + "/" + pRec.getId() + "/" + imageFile
                var context = "" + (pRec.get("context") || "")
                photoUrls.push({ url: photoUrl, context: context, created: "" + (pRec.get("created") || "") })
            }
        }
    } catch (err) {
        $app.logger().warn("StepReport: photos fetch failed", "error", "" + err)
    }

    // ── 9. Fetch proof PDF attachments ──
    var proofPdfPaths = []
    try {
        var proofRecords = $app.dao().findRecordsByFilter(
            "pm_card_attachments",
            'tier = "' + tierId + '" && is_proof = true',
            "-created", 50, 0
        )
        for (var pri = 0; pri < proofRecords.length; pri++) {
            var pAtt = proofRecords[pri]
            var pFile = "" + (pAtt.get("file") || "")
            if (!pFile) continue
            if (!pFile.toLowerCase().endsWith(".pdf")) continue
            var pName = "" + (pAtt.get("name") || pFile)
            var pdfUrl = "http://127.0.0.1:8090/api/files/" + pAtt.collection().name + "/" + pAtt.getId() + "/" + pFile
            var localPath = $os.tempDir() + "/proof_" + pri + "_" + Date.now() + ".pdf"
            try {
                $os.cmd("curl", "-s", "-o", localPath, pdfUrl).run()
                proofPdfPaths.push({ name: pName, path: localPath })
            } catch (dlErr) {
                $app.logger().warn("StepReport: failed to download proof PDF", "url", pdfUrl, "error", "" + dlErr)
            }
        }
    } catch (err) {
        $app.logger().warn("StepReport: proof fetch failed", "error", "" + err)
    }

    // ── 10. Parse tier data ──
    var stepLevel = "" + (tier.get("level") || "?")
    var intervention = "" + (tier.get("intervention") || "N/A")
    var stepCode = "" + (tier.get("step_code") || "")
    var estDays = Number(tier.get("estDays")) || 0
    var actualDays = Number(tier.get("actualDays")) || 0
    var startedAt = "" + (tier.get("startedAt") || "")
    var completedAt = "" + (tier.get("completedAt") || "")
    if (actualDays === 0 && startedAt && completedAt) {
        try {
            var sd = new Date(startedAt.replace(" ", "T"))
            var cd = new Date(completedAt.replace(" ", "T"))
            if (!isNaN(sd.getTime()) && !isNaN(cd.getTime())) {
                actualDays = Math.max(1, Math.round((cd - sd) / (1000 * 60 * 60 * 24)))
            }
        } catch (e) { /* keep 0 */ }
    }
    var scoreU = Number(tier.get("u")) || 0
    var scoreB = Number(tier.get("b")) || 0
    var scoreD = Number(tier.get("d")) || 0
    var scoreN = Number(tier.get("n")) || 0
    var scoreK = Number(tier.get("k")) || 0
    var scoreFinal = Number(tier.get("scoreFinal")) || 0
    var riskFinal = Number(tier.get("riskFinal")) || 0
    var isEmergency = !!tier.get("emergency")
    var isExternalDep = !!tier.get("externalDependency")

    var URGENCY_DEFS = {
        10: "Seguridad inmediata / peligro de vida", 9: "Ventana cr\u00edtica", 8: "Casi cr\u00edtico",
        7: "Da\u00f1o grave si se ignora", 6: "Afecta servicios/operaciones", 5: "Serio pero manejable",
        4: "Fricci\u00f3n/ineficiencia real", 3: "\u00datil pero aplazable", 2: "Mejora menor", 1: "Deseable"
    }
    var BREADTH_DEFS = { 1: "1 persona", 2: "2\u201310 personas", 3: "10\u201350 personas", 4: "50\u2013500 personas (Comunidad)", 5: "500+ personas (Regi\u00f3n)" }
    var DEPTH_DEFS = { 1: "Deseable", 2: "Peque\u00f1a mejora de calidad de vida", 3: "Beneficio material claro", 4: "Transformador", 5: "Seguridad / cambio de vida" }
    var NEGLECTEDNESS_DEFS = { 1: "Ya cubierto", 2: "Probablemente cubierto", 3: "Neutral", 4: "Subfinanciado", 5: "Altamente desatendido" }
    var CONFIDENCE_DEFS = { "1": "Casi seguro", "0.9": "Muy probable", "0.8": "Alg\u00fan riesgo", "0.7": "Alta variabilidad", "0.6": "Muy incierto" }

    // PB Goja returns JSON fields as Go []byte (array of ASCII codes).
    function goJsonToStr(raw) {
        if (typeof raw === "string") return raw
        if (!raw || typeof raw !== "object") return ""
        var arr = JSON.parse(JSON.stringify(raw))
        if (Array.isArray(arr) && arr.length > 0 && typeof arr[0] === "number") {
            return String.fromCharCode.apply(null, arr)
        }
        return JSON.stringify(raw)
    }
    function cleanObj(raw) {
        try { return JSON.parse(goJsonToStr(raw) || "{}") }
        catch (e) { return {} }
    }
    var plannedCosts = cleanObj(tier.get("monetaryCosts"))
    var verifiedCosts = cleanObj(tier.get("verifiedMonetaryCosts"))

    var inkindPeople = Number(tier.get("verifiedInkindPeople") || tier.get("inkindPeople")) || 0
    var inkindHours = Number(tier.get("verifiedInkindHours") || tier.get("inkindHours")) || 0
    var inkindRate = Number(tier.get("verifiedInkindRate") || tier.get("inkindRate")) || 0
    var communityPeople = Number(tier.get("verifiedCommunityPeople") || tier.get("communityPeople")) || 0
    var communityHours = Number(tier.get("verifiedCommunityHours") || tier.get("communityHours")) || 0
    var communityRate = Number(tier.get("verifiedCommunityRate") || tier.get("communityRate")) || 0

    var projectTitle = "" + (project.get("title") || "Proyecto sin t\u00edtulo")
    var projectLocation = "" + (project.get("location") || "")
    var projectDescription = "" + (project.get("description") || "")
    projectDescription = projectDescription.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()

    var totalSteps = 0
    var stepSummaries = []
    try {
        var allTiers = $app.dao().findRecordsByFilter("tiers", 'project = "' + projectId + '"', "level", 10, 0)
        totalSteps = allTiers.length
        for (var si = 0; si < allTiers.length; si++) {
            var st = allTiers[si]
            stepSummaries.push({
                level: Number(st.get("level")) || (si + 1),
                intervention: "" + (st.get("intervention") || ""),
                status: "" + (st.get("status") || "pending")
            })
        }
    } catch (e) { totalSteps = 0 }

    // ── 11. Call OpenAI ──
    var aiData = {
        projectTitle: projectTitle,
        projectLocation: projectLocation,
        projectDescription: projectDescription.substring(0, 500),
        stepLevel: stepLevel,
        intervention: intervention,
        totalSteps: totalSteps,
        steps: stepSummaries,
        estDays: estDays,
        actualDays: actualDays,
        scoreFinal: scoreFinal,
        riskFinal: riskFinal,
        memberNames: memberNames,
        transactionCount: transactions.length,
        photoCount: photoUrls.length
    }

    var systemPrompt = "Eres un redactor experto de informes de proyectos para una ONG de desarrollo rural. " +
        "Genera un resumen profesional. Responde SOLO con JSON v\u00e1lido con este campo: " +
        '"projectSummary" (3-4 oraciones en espa\u00f1ol). Estructura: ' +
        "1) Resume brevemente el proyecto seg\u00fan su descripci\u00f3n. " +
        "2) Menciona cu\u00e1ntos pasos tiene el proyecto y describe brevemente qu\u00e9 hace cada uno (usa el campo 'intervention' de cada paso). " +
        "3) Indica el estado actual del proyecto: si todos los pasos est\u00e1n completados, el proyecto est\u00e1 finalizado; " +
        "si hay pasos en progreso (in_progress) o pendientes (pending/backlog), el proyecto a\u00fan est\u00e1 en curso. " +
        "S\u00e9 conciso, profesional y basado en datos."

    var aiResult = { projectSummary: "" }
    try {
        var aiRes = $http.send({
            url: "https://api.openai.com/v1/chat/completions",
            method: "POST",
            headers: {
                "content-type": "application/json",
                "authorization": "Bearer " + apiKey
            },
            body: JSON.stringify({
                model: "gpt-4o-mini",
                temperature: 0.3,
                max_tokens: 1500,
                response_format: { type: "json_object" },
                messages: [
                    { role: "system", content: systemPrompt },
                    { role: "user", content: JSON.stringify(aiData) }
                ]
            }),
            timeout: 60
        })

        if (aiRes.statusCode === 200 && aiRes.json && aiRes.json.choices && aiRes.json.choices.length > 0) {
            var aiContent = aiRes.json.choices[0].message.content || "{}"
            try {
                var parsed = JSON.parse(aiContent)
                aiResult.projectSummary = "" + (parsed.projectSummary || "")
            } catch (parseErr) {
                $app.logger().warn("StepReport: AI response parse failed", "content", aiContent)
                aiResult.projectSummary = projectDescription.substring(0, 300)
            }
        } else {
            $app.logger().warn("StepReport: OpenAI API error", "status", "" + aiRes.statusCode)
        }
    } catch (aiErr) {
        $app.logger().warn("StepReport: OpenAI call failed", "error", "" + aiErr)
        aiResult.projectSummary = projectDescription.substring(0, 300)
    }

    // ── 12. Build HTML ──
    function formatDate(isoStr) {
        if (!isoStr) return "N/A"
        try {
            var str = ("" + isoStr).trim()
            str = str.replace(" ", "T")
            var d = new Date(str)
            if (isNaN(d.getTime())) return "" + isoStr
            var months = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"]
            return d.getDate() + " de " + months[d.getMonth()] + " de " + d.getFullYear()
        } catch (e) { return "" + isoStr }
    }
    function formatDateShort(isoStr) {
        if (!isoStr) return ""
        try {
            var str = ("" + isoStr).trim().replace(" ", "T")
            var d = new Date(str)
            if (isNaN(d.getTime())) return "" + isoStr
            var dd = ("0" + d.getDate()).slice(-2)
            var mm = ("0" + (d.getMonth() + 1)).slice(-2)
            return dd + "/" + mm + "/" + d.getFullYear()
        } catch (e) { return "" + isoStr }
    }
    function formatMoney(n) {
        return (Number(n) || 0).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",")
    }
    function esc(s) {
        return ("" + (s || "")).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
    }

    // Aggregate actual spend from transactions by cost type (matches GM logic)
    var spentByCostType = {}
    for (var tci = 0; tci < transactions.length; tci++) {
        var txCtId = transactions[tci].costTypeId
        if (txCtId) {
            spentByCostType[txCtId] = (spentByCostType[txCtId] || 0) + Math.abs(transactions[tci].amount)
        }
    }

    // Collect all cost type IDs from planned budget + actual transactions
    var allCostTypeIds = {}
    for (var k in plannedCosts) allCostTypeIds[k] = true
    var spentKeys = Object.keys(spentByCostType)
    for (var sk = 0; sk < spentKeys.length; sk++) allCostTypeIds[spentKeys[sk]] = true

    var monetaryBudgetHtml = ""
    var totalMonPlanned = 0
    var totalMonSpent = 0
    var allCtIdList = Object.keys(allCostTypeIds)
    for (var ctIdx = 0; ctIdx < allCtIdList.length; ctIdx++) {
        var ctId = allCtIdList[ctIdx]
        var p = Number(plannedCosts[ctId]) || 0
        var spent = Number(spentByCostType[ctId]) || 0
        var diff = p - spent
        totalMonPlanned += p
        totalMonSpent += spent
        var diffClass = diff > 0 ? "diff-positive" : diff < 0 ? "diff-negative" : ""
        var diffStr = diff > 0 ? "+" + formatMoney(diff) : diff < 0 ? "-" + formatMoney(Math.abs(diff)) : "0.00"
        var ctName = costTypeMap[ctId] || ctId
        monetaryBudgetHtml += '<tr><td>' + esc(ctName) + '</td><td class="num">' + formatMoney(p) + '</td><td class="num">' + formatMoney(spent) + '</td><td class="num ' + diffClass + '">' + diffStr + '</td></tr>\n'
    }
    var totalMonDiff = totalMonPlanned - totalMonSpent
    var totalMonDiffClass = totalMonDiff > 0 ? "diff-positive" : totalMonDiff < 0 ? "diff-negative" : ""
    var totalMonDiffStr = totalMonDiff > 0 ? "+" + formatMoney(totalMonDiff) : totalMonDiff < 0 ? "-" + formatMoney(Math.abs(totalMonDiff)) : "0.00"

    // Monetary transaction rows
    var txRowsHtml = ""
    for (var txi2 = 0; txi2 < transactions.length; txi2++) {
        var txr = transactions[txi2]
        var txDate = txr.date ? formatDateShort(txr.date) : ""
        txRowsHtml += '<tr><td>' + esc(txDate) + '</td><td>' + esc(txr.user) + '</td><td>' + esc(txr.categoryName) + '</td><td>' + esc(txr.description || '') + '</td><td class="num">' + formatMoney(Math.abs(txr.amount)) + '</td></tr>\n'
    }

    // Labor budget
    var plannedInkindTotal = Number(tier.get("inkindPeople") || 0) * Number(tier.get("inkindHours") || 0) * Number(tier.get("inkindRate") || 0)
    var plannedCommunityTotal = Number(tier.get("communityPeople") || 0) * Number(tier.get("communityHours") || 0) * Number(tier.get("communityRate") || 0)
    var verifiedInkindTotal = inkindPeople * inkindHours * inkindRate
    var verifiedCommunityTotal = communityPeople * communityHours * communityRate
    var hasInkind = plannedInkindTotal > 0 || verifiedInkindTotal > 0
    var hasCommunity = plannedCommunityTotal > 0 || verifiedCommunityTotal > 0

    var loggedInkindValue = 0
    var loggedCommunityValue = 0
    for (var lvi = 0; lvi < laborLogs.length; lvi++) {
        var lv = laborLogs[lvi]
        var lvVal = lv.people * lv.hours * (lv.rate || (lv.type === "inkind" ? inkindRate : communityRate))
        if (lv.type === "inkind") loggedInkindValue += lvVal
        else loggedCommunityValue += lvVal
    }
    var laborTotalPlanned = plannedInkindTotal + plannedCommunityTotal
    var laborTotalLogged = loggedInkindValue + loggedCommunityValue

    // Donations
    var donationsRaw = tier.get("donations")
    var donations = []
    try { donations = JSON.parse(goJsonToStr(donationsRaw) || "[]") } catch (e) { donations = [] }
    if (!Array.isArray(donations)) donations = []
    var donationsTotal = 0
    for (var di = 0; di < donations.length; di++) donationsTotal += Number(donations[di].value) || 0

    // Total step values (monetary + labor + donations)
    var valorPlanificado = totalMonPlanned + laborTotalPlanned + donationsTotal
    var valorEjecutado = totalMonSpent + laborTotalLogged + donationsTotal

    // Labor log rows
    var laborLogRowsHtml = ""
    for (var lri = 0; lri < laborLogs.length; lri++) {
        var lr = laborLogs[lri]
        var lrDate = lr.date ? formatDateShort(lr.date) : ""
        var lrRate = lr.rate || (lr.type === "inkind" ? inkindRate : communityRate)
        var lrValue = lr.people * lr.hours * lrRate
        var lrType = lr.type === "inkind" ? "En Especie (Aurora)" : "Comunitario"
        laborLogRowsHtml += '<tr><td>' + esc(lrDate) + '</td><td>' + esc(lr.user) + '</td><td>' + esc(lrType) + '</td><td>' + (lr.donor ? esc(lr.donor) : '&mdash;') + '</td><td class="num">' + lr.hours + '</td><td class="num">' + formatMoney(lrRate) + '</td><td class="num">' + formatMoney(lrValue) + '</td></tr>\n'
    }

    // Team members
    var teamHtml = ""
    for (var mni = 0; mni < memberNames.length; mni++) {
        var mName = memberNames[mni]
        var initials = mName.split(" ").map(function(w) { return w.charAt(0).toUpperCase() }).join("").substring(0, 2)
        teamHtml += '<div class="team-member"><div class="team-avatar">' + esc(initials) + '</div> ' + esc(mName) + '</div>\n'
    }
    if (!teamHtml) teamHtml = '<div style="color:#94a3b8; font-style:italic; font-size:10px;">No hay miembros del equipo asignados.</div>'

    // Timeline bar
    var timelineBarHtml = ""
    if (estDays > 0 && actualDays > 0) {
        if (actualDays <= estDays) {
            timelineBarHtml = '<div class="est" style="flex:' + actualDays + ';">' + actualDays + ' d\u00edas (est. ' + estDays + ')</div>'
            if (actualDays < estDays) {
                timelineBarHtml += '<div class="under" style="flex:' + (estDays - actualDays) + ';">-' + (estDays - actualDays) + ' d\u00edas</div>'
            }
        } else {
            timelineBarHtml = '<div class="est" style="flex:' + estDays + ';">Est. ' + estDays + ' d\u00edas</div>'
            timelineBarHtml += '<div class="extra" style="flex:' + (actualDays - estDays) + ';">+' + (actualDays - estDays) + ' d\u00edas</div>'
        }
    }

    // Photo grid (Annex #2) — built as a 2-column table for WeasyPrint
    var photoHtml = '<table class="photo-table">'
    for (var phi = 0; phi < photoUrls.length; phi++) {
        var ph = photoUrls[phi]
        var caption = ph.context ? ph.context.replace(/_/g, " ") : ""
        if (ph.created) {
            var pDate = formatDateShort(ph.created)
            caption += (caption ? " \u2014 " : "") + pDate
        }
        if (phi % 2 === 0) photoHtml += '<tr>'
        photoHtml += '<td><img src="' + esc(ph.url) + '" alt="Foto"><div class="photo-caption">' + esc(caption) + '</div></td>'
        if (phi % 2 === 1) photoHtml += '</tr>'
    }
    if (photoUrls.length % 2 === 1) photoHtml += '<td></td></tr>'
    photoHtml += '</table>'

    var hasProofs = proofPdfPaths.length > 0
    var hasPhotos = photoUrls.length > 0
    var hasTransactions = transactions.length > 0

    var organizationName = "YOUR ORGANIZATION"
    var generatedDate = formatDate(new Date().toISOString())
    var completionDateStr = formatDate(completedAt)

    // Build full HTML
    var html = '<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>Informe de Finalizaci\u00f3n de Paso</title><style>'
    html += '@page{size:A4;margin:20mm 18mm 22mm 18mm;@bottom-center{content:element(page-footer);width:100%;}}*{margin:0;padding:0;box-sizing:border-box;}'
    html += 'body{font-family:"Segoe UI",Tahoma,Geneva,Verdana,sans-serif;font-size:11px;color:#1e293b;line-height:1.5;background:#fff;}'
    html += '.report-header{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid ' + primaryColor + ';padding-bottom:14px;margin-bottom:18px;}'
    html += '.report-header .org-name{font-size:9px;text-transform:uppercase;letter-spacing:1.5px;color:' + primaryColor + ';font-weight:700;margin-bottom:4px;}'
    html += '.report-header h1{font-size:20px;font-weight:800;color:#1e293b;margin-bottom:2px;}'
    html += '.report-header .subtitle{font-size:12px;color:#64748b;}'
    html += '.report-header .meta{text-align:right;font-size:10px;color:#64748b;}'
    html += '.report-header .meta .date{font-size:11px;font-weight:600;color:#1e293b;}'
    html += '.section{margin-bottom:22px;}'
    html += '.section-title{font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.8px;color:' + primaryColor + ';border-bottom:1px solid #e2e8f0;padding-bottom:4px;margin-bottom:8px;}'
    html += '.section-body{font-size:11px;color:#334155;line-height:1.6;}'
    html += '.info-table{width:100%;border-collapse:collapse;font-size:11px;margin-bottom:4px;}'
    html += '.info-table td{padding:3px 20px 3px 0;vertical-align:top;width:50%;}'
    html += '.info-table .label{color:#64748b;font-weight:600;font-size:10px;text-transform:uppercase;letter-spacing:.5px;}'
    html += '.info-table .value{color:#1e293b;}'
    html += 'table.data{width:100%;border-collapse:collapse;font-size:9px;margin-top:6px;table-layout:fixed;}'
    html += 'table.data thead th{background:#f8fafc;color:#475569;font-weight:700;font-size:9px;text-transform:uppercase;letter-spacing:.5px;padding:6px 8px;text-align:left;border-bottom:2px solid #e2e8f0;}'
    html += 'table.data thead th.num{text-align:right;}'
    html += 'table.data tbody td{padding:5px 8px;border-bottom:1px solid #f1f5f9;color:#334155;}'
    html += 'table.data tbody td.num{text-align:right;font-variant-numeric:tabular-nums;}'
    html += 'table.data tbody tr:last-child td{border-bottom:none;}'
    html += 'table.data tfoot td{padding:6px 8px;font-weight:700;border-top:2px solid #e2e8f0;color:#1e293b;}'
    html += 'table.data tfoot td.num{text-align:right;}'
    html += '.diff-positive{color:#16a34a;}.diff-negative{color:#dc2626;}'
    html += '.timeline-bar{display:flex;align-items:center;gap:0;margin:8px 0;height:28px;border-radius:6px;overflow:hidden;font-size:9px;font-weight:600;}'
    html += '.timeline-bar .est{background:#ede9fe;color:' + primaryColor + ';height:100%;display:flex;align-items:center;justify-content:center;}'
    html += '.timeline-bar .extra{background:#fee2e2;color:#dc2626;height:100%;display:flex;align-items:center;justify-content:center;}'
    html += '.timeline-bar .under{background:#dcfce7;color:#16a34a;height:100%;display:flex;align-items:center;justify-content:center;}'
    html += '.team-list{display:flex;flex-wrap:wrap;gap:6px;}'
    html += '.team-member{display:inline-flex;align-items:center;gap:8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:20px;padding:3px 12px 3px 3px;font-size:10px;color:#334155;}'
    html += '.team-avatar{width:20px;height:20px;border-radius:50%;background:' + primaryColor + ';color:#fff;display:flex;align-items:center;justify-content:center;font-size:9px;font-weight:700;}'
    html += '.annex-header{page-break-before:always;font-size:14px;font-weight:800;color:' + primaryColor + ';border-bottom:2px solid ' + primaryColor + ';padding-bottom:8px;margin-bottom:14px;margin-top:0;}'
    html += '.photo-table{width:100%;border-collapse:separate;border-spacing:8px;}'
    html += '.photo-table td{width:50%;vertical-align:top;padding:0;}'
    html += '.photo-table img{width:100%;border-radius:6px;border:1px solid #e2e8f0;}'
    html += '.photo-caption{font-size:8px;color:#94a3b8;text-align:center;margin-top:2px;margin-bottom:8px;}'
    html += '.page-footer{position:running(page-footer);border-top:1px solid #e2e8f0;padding-top:4px;}'
    html += '.page-footer table{width:100%;border-collapse:collapse;}'
    html += '.page-footer td{font-size:9px;color:#94a3b8;padding:0;vertical-align:middle;}'
    html += '.page-footer td.right{text-align:right;}'
    html += '.scoring-card{background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:10px 14px;margin-bottom:10px;}'
    html += '.scoring-card .sc-header{display:flex;justify-content:space-between;align-items:baseline;margin-bottom:4px;}'
    html += '.scoring-card .sc-name{font-size:12px;font-weight:700;color:#1e293b;}'
    html += '.scoring-card .sc-value{font-size:18px;font-weight:800;color:' + primaryColor + ';}'
    html += '.scoring-card .sc-label{font-size:10px;color:#475569;font-weight:600;}'
    html += '.scoring-card .sc-desc{font-size:10px;color:#64748b;margin-top:2px;}'
    html += '.scoring-flag{display:inline-flex;align-items:center;gap:4px;padding:4px 10px;border-radius:6px;font-size:10px;font-weight:600;margin-right:8px;margin-bottom:8px;}'
    html += '.scoring-flag.active{background:#fef2f2;border:1px solid #fecaca;color:#dc2626;}'
    html += '.scoring-flag.inactive{background:#f8fafc;border:1px solid #e2e8f0;color:#94a3b8;}'
    html += '</style></head><body>'

    // Header
    html += '<div class="report-header"><div>'
    html += '<div class="org-name">' + esc(organizationName) + '</div>'
    html += '<h1>' + esc(projectTitle) + '</h1>'
    html += '<div class="subtitle">Informe de Finalizaci\u00f3n &mdash; Paso ' + esc(stepLevel) + '</div>'
    html += '</div><div class="meta">'
    html += '<div class="date">' + esc(generatedDate) + '</div>'
    html += '<div>Your Location</div>'
    html += '</div></div>'

    // Project Summary
    html += '<div class="section"><div class="section-title">Resumen del Proyecto</div>'
    html += '<div class="section-body">' + esc(aiResult.projectSummary || projectDescription.substring(0, 300)) + '</div></div>'

    // Step Details
    html += '<div class="section"><div class="section-title">Detalles del Paso</div>'
    html += '<table class="info-table"><tr>'
    html += '<td><span class="label">Paso</span><br><span class="value">' + esc(stepLevel) + ' de ' + totalSteps + '</span></td>'
    html += '<td><span class="label">Intervenci\u00f3n</span><br><span class="value">' + esc(intervention) + '</span></td>'
    html += '</tr><tr>'
    html += '<td><span class="label">Estado</span><br><span class="value">Completado</span></td>'
    html += '<td><span class="label">C\u00f3digo del Paso</span><br><span class="value">' + esc(stepCode) + '</span></td>'
    html += '</tr><tr>'
    html += '<td><span class="label">Valor Planificado</span><br><span class="value">$' + formatMoney(valorPlanificado) + '</span></td>'
    html += '<td><span class="label">Valor Ejecutado</span><br><span class="value">$' + formatMoney(valorEjecutado) + '</span></td>'
    html += '</tr></table></div>'

    // Timeline
    html += '<div class="section"><div class="section-title">Cronolog\u00eda</div>'
    html += '<table class="info-table"><tr>'
    html += '<td><span class="label">Inicio</span><br><span class="value">' + esc(formatDate(startedAt)) + '</span></td>'
    html += '<td><span class="label">Finalizaci\u00f3n</span><br><span class="value">' + esc(completionDateStr) + '</span></td>'
    html += '</tr><tr>'
    html += '<td><span class="label">Duraci\u00f3n Estimada</span><br><span class="value">' + estDays + ' d\u00edas</span></td>'
    html += '<td><span class="label">Duraci\u00f3n Real</span><br><span class="value">' + actualDays + ' d\u00edas</span></td>'
    html += '</tr></table>'
    if (timelineBarHtml) html += '<div class="timeline-bar">' + timelineBarHtml + '</div>'
    html += '</div>'

    // Team Members (after Cronolog\u00eda)
    html += '<div class="section"><div class="section-title">Miembros del Equipo</div>'
    html += '<div class="team-list">' + teamHtml + '</div></div>'

    // Contact section
    html += '<div class="section"><div class="section-title">Para Reportes y Preguntas</div>'
    html += '<div class="section-body">Puedes enviar un mensaje en WhatsApp a este n\u00famero: <strong>+507 0000-0000</strong><br>'
    html += 'Si necesitas el c\u00f3digo del paso, utiliza lo siguiente: <strong>' + esc(stepCode) + '</strong></div></div>'

    // Anexos index
    html += '<div class="section"><div class="section-title">Anexos</div>'
    html += '<div class="section-body" style="font-size:10px;">'
    html += '<strong>Anexo #1</strong> &mdash; Presupuesto, Transacciones, Donaciones y Ventas (presupuesto monetario, transacciones, trabajo en especie y comunitario, donaciones, ventas)<br>'
    if (hasPhotos) html += '<strong>Anexo #2</strong> &mdash; Galer\u00eda Fotogr\u00e1fica (' + photoUrls.length + ' fotos)<br>'
    var scoringAnnexNum = hasPhotos ? 3 : 2
    html += '<strong>Anexo #' + scoringAnnexNum + '</strong> &mdash; Detalles de Puntuaci\u00f3n de Impacto'
    if (hasProofs) html += '<br><em>Prueba documental adjunta como p\u00e1ginas adicionales al final del informe.</em>'
    html += '</div></div>'

    // Footer (running elements placed in @page:first margin area by WeasyPrint)
    html += '<div class="page-footer"><table><tr><td>Generado el ' + esc(generatedDate) + '</td><td class="right">' + esc(organizationName) + '</td></tr></table></div>'

    // Anexo #1 — Presupuesto, Transacciones, Donaciones y Ventas
    html += '<h2 class="annex-header">Anexo #1 &mdash; Presupuesto, Transacciones, Donaciones y Ventas</h2>'

    // Section 1: Monetary Budget
    html += '<div class="section"><div class="section-title">Presupuesto Monetario</div>'
    html += '<table class="data"><thead><tr><th>Tipo de Costo</th><th class="num">Planificado ($)</th><th class="num">Ejecutado ($)</th><th class="num">Diferencia ($)</th></tr></thead>'
    html += '<tbody>' + monetaryBudgetHtml + '</tbody>'
    html += '<tfoot><tr><td>Total</td><td class="num">' + formatMoney(totalMonPlanned) + '</td><td class="num">' + formatMoney(totalMonSpent) + '</td><td class="num ' + totalMonDiffClass + '">' + totalMonDiffStr + '</td></tr></tfoot></table></div>'

    // Section 2: Monetary Transactions
    html += '<div class="section"><div class="section-title">Transacciones Monetarias</div>'
    if (hasTransactions) {
        html += '<table class="data"><thead><tr><th>Fecha</th><th>Verificado por</th><th>Categor\u00eda</th><th>Descripci\u00f3n</th><th class="num">Monto ($)</th></tr></thead>'
        html += '<tbody>' + txRowsHtml + '</tbody></table>'
    } else {
        html += '<div class="section-body" style="color:#94a3b8;font-style:italic;">No hay transacciones monetarias vinculadas a este paso.</div>'
    }
    html += '</div>'

    // Section 3: In-Kind & Labor Budget
    if (hasInkind || hasCommunity) {
        html += '<div class="section"><div class="section-title">Presupuesto de Trabajo en Especie y Comunitario</div>'
        html += '<table class="data"><thead><tr><th>Tipo</th><th class="num">Planificado ($)</th><th class="num">Ejecutado ($)</th><th class="num">Diferencia ($)</th></tr></thead><tbody>'
        if (hasInkind) {
            var ikDiff = plannedInkindTotal - loggedInkindValue
            var ikDiffClass = ikDiff > 0 ? "diff-positive" : ikDiff < 0 ? "diff-negative" : ""
            var ikDiffStr = ikDiff > 0 ? "+" + formatMoney(ikDiff) : ikDiff < 0 ? "-" + formatMoney(Math.abs(ikDiff)) : "0.00"
            html += '<tr><td>En Especie (Aurora)</td><td class="num">' + formatMoney(plannedInkindTotal) + '</td><td class="num">' + formatMoney(loggedInkindValue) + '</td><td class="num ' + ikDiffClass + '">' + ikDiffStr + '</td></tr>'
        }
        if (hasCommunity) {
            var cmDiff = plannedCommunityTotal - loggedCommunityValue
            var cmDiffClass = cmDiff > 0 ? "diff-positive" : cmDiff < 0 ? "diff-negative" : ""
            var cmDiffStr = cmDiff > 0 ? "+" + formatMoney(cmDiff) : cmDiff < 0 ? "-" + formatMoney(Math.abs(cmDiff)) : "0.00"
            html += '<tr><td>Comunitario</td><td class="num">' + formatMoney(plannedCommunityTotal) + '</td><td class="num">' + formatMoney(loggedCommunityValue) + '</td><td class="num ' + cmDiffClass + '">' + cmDiffStr + '</td></tr>'
        }
        var laborTotalDiff = laborTotalPlanned - laborTotalLogged
        var laborDiffClass = laborTotalDiff > 0 ? "diff-positive" : laborTotalDiff < 0 ? "diff-negative" : ""
        var laborDiffStr = laborTotalDiff > 0 ? "+" + formatMoney(laborTotalDiff) : laborTotalDiff < 0 ? "-" + formatMoney(Math.abs(laborTotalDiff)) : "0.00"
        html += '</tbody><tfoot><tr><td>Total</td><td class="num">' + formatMoney(laborTotalPlanned) + '</td><td class="num">' + formatMoney(laborTotalLogged) + '</td><td class="num ' + laborDiffClass + '">' + laborDiffStr + '</td></tr></tfoot></table></div>'
    }

    // Section 4: Labor Transactions
    if (laborLogs.length > 0) {
        html += '<div class="section"><div class="section-title">Transacciones de Trabajo en Especie</div>'
        html += '<table class="data"><thead><tr><th>Fecha</th><th>Verificado por</th><th>Tipo</th><th>Donante</th><th class="num">Horas</th><th class="num">Tarifa ($/hr)</th><th class="num">Valor ($)</th></tr></thead>'
        html += '<tbody>' + laborLogRowsHtml + '</tbody></table></div>'
    }

    // Section 5: Donations
    if (donations.length > 0) {
        html += '<div class="section"><div class="section-title">Donaciones Recibidas</div>'
        html += '<table class="data"><thead><tr><th>Donante</th><th>Descripci\u00f3n</th><th>Tipo</th><th class="num">Valor ($)</th></tr></thead><tbody>'
        for (var dri = 0; dri < donations.length; dri++) {
            var don = donations[dri]
            var donType = ("" + (don.type || "")).replace(/_/g, " ")
            html += '<tr><td>' + esc("" + (don.donorName || "An\u00f3nimo")) + '</td><td>' + esc("" + (don.description || "")) + '</td><td>' + esc(donType) + '</td><td class="num">' + formatMoney(Number(don.value) || 0) + '</td></tr>'
        }
        html += '</tbody><tfoot><tr><td colspan="3">Total Donaciones</td><td class="num">' + formatMoney(donationsTotal) + '</td></tr></tfoot></table></div>'
    }

    // Section 6: Sales (Ventas)
    if (salesTransactions.length > 0) {
        html += '<div class="section"><div class="section-title">Ventas y Recaudaci\u00f3n de Fondos</div>'
        html += '<table class="data"><thead><tr><th>Fecha</th><th>Verificado por</th><th>Categor\u00eda</th><th>Descripci\u00f3n</th><th class="num">Monto ($)</th></tr></thead><tbody>'
        for (var sri = 0; sri < salesTransactions.length; sri++) {
            var sr = salesTransactions[sri]
            var srDate = sr.date ? formatDateShort(sr.date) : ""
            html += '<tr><td>' + esc(srDate) + '</td><td>' + esc(sr.user) + '</td><td>' + esc(sr.categoryName) + '</td><td>' + esc(sr.description) + '</td><td class="num">' + formatMoney(sr.amount) + '</td></tr>\n'
        }
        html += '</tbody><tfoot><tr><td colspan="4">Total Ventas</td><td class="num">' + formatMoney(salesTotalAmount) + '</td></tr></tfoot></table>'
        if (salesNotes) {
            html += '<div style="margin-top:8px;padding:8px 12px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:6px;font-size:11px;color:#166534;"><strong>Notas:</strong> ' + esc(salesNotes) + '</div>'
        }
        html += '</div>'
    }

    // Anexo #2 — Galer\u00eda Fotogr\u00e1fica
    if (hasPhotos) {
        html += '<h2 class="annex-header">Anexo #2 &mdash; Galer\u00eda Fotogr\u00e1fica</h2>'
        html += photoHtml
    }

    // Anexo #3 — Detalles de Puntuaci\u00f3n de Impacto
    var scoringAnnexLabel = hasPhotos ? "3" : "2"
    html += '<h2 class="annex-header">Anexo #' + scoringAnnexLabel + ' &mdash; Detalles de Puntuaci\u00f3n de Impacto</h2>'
    html += '<div class="section-body" style="margin-bottom:14px;">'
    html += '<strong>\u00bfQu\u00e9 es el sistema de puntuaci\u00f3n?</strong><br>'
    html += 'El sistema de puntuaci\u00f3n de impacto es una herramienta de priorizaci\u00f3n utilizada por la ONG para asignar recursos de manera objetiva y transparente. '
    html += 'Cada paso de un proyecto es evaluado con variables cuantitativas que miden su urgencia, alcance, profundidad del beneficio, nivel de desatenci\u00f3n y confianza en su \u00e9xito.<br><br>'
    html += '<strong>\u00bfPor qu\u00e9 es importante?</strong><br>'
    html += 'Este sistema garantiza que los fondos disponibles se dirijan primero a las intervenciones con mayor retorno social por d\u00f3lar invertido. '
    html += 'Permite comparar pasos de distintos proyectos bajo un criterio unificado, reduciendo sesgos y asegurando que las comunidades con necesidades m\u00e1s cr\u00edticas reciban atenci\u00f3n prioritaria. '
    html += 'A continuaci\u00f3n se detallan las puntuaciones asignadas a este paso.'
    html += '</div>'

    // Urgency
    var uLabel = URGENCY_DEFS[scoreU] || ""
    html += '<div class="scoring-card">'
    html += '<div class="sc-header"><span class="sc-name">Urgencia</span><span class="sc-value">' + scoreU + '</span></div>'
    html += '<div class="sc-desc">\u00bfEs urgente hacerlo ahora? Escala: 1 (deseable) a 10 (seguridad inmediata / peligro de vida).</div>'
    html += '<div style="height:6px;"></div>'
    html += '<div class="sc-label">Clasificaci\u00f3n de este paso: <strong>' + esc(uLabel) + '</strong></div>'
    html += '</div>'

    // Breadth
    var bLabel = BREADTH_DEFS[scoreB] || ""
    html += '<div class="scoring-card">'
    html += '<div class="sc-header"><span class="sc-name">Alcance</span><span class="sc-value">' + scoreB + '</span></div>'
    html += '<div class="sc-desc">\u00bfCu\u00e1ntas personas se benefician de esta intervenci\u00f3n? Escala: 1 (individual) a 5 (500+ personas / regi\u00f3n).</div>'
    html += '<div style="height:6px;"></div>'
    html += '<div class="sc-label">Clasificaci\u00f3n de este paso: <strong>' + esc(bLabel) + '</strong></div>'
    html += '</div>'

    // Depth
    var dLabel = DEPTH_DEFS[scoreD] || ""
    html += '<div class="scoring-card">'
    html += '<div class="sc-header"><span class="sc-name">Profundidad</span><span class="sc-value">' + scoreD + '</span></div>'
    html += '<div class="sc-desc">\u00bfCu\u00e1nto cambia la vida de los beneficiarios? Escala: 1 (conveniencia menor) a 5 (seguridad / cambio de vida).</div>'
    html += '<div style="height:6px;"></div>'
    html += '<div class="sc-label">Clasificaci\u00f3n de este paso: <strong>' + esc(dLabel) + '</strong></div>'
    html += '</div>'

    // Neglectedness
    var nLabel = NEGLECTEDNESS_DEFS[scoreN] || ""
    html += '<div class="scoring-card">'
    html += '<div class="sc-header"><span class="sc-name">Desatenci\u00f3n</span><span class="sc-value">' + scoreN + '</span></div>'
    html += '<div class="sc-desc">\u00bfAlguien m\u00e1s financiar\u00eda esto si nosotros no lo hacemos? Escala: 1 (ya cubierto por gobierno/otros) a 5 (altamente desatendido).</div>'
    html += '<div style="height:6px;"></div>'
    html += '<div class="sc-label">Clasificaci\u00f3n de este paso: <strong>' + esc(nLabel) + '</strong></div>'
    html += '</div>'

    // Confidence
    var kKey = (Math.round(scoreK * 10) / 10).toString()
    var kLabel = CONFIDENCE_DEFS[kKey] || ""
    html += '<div class="scoring-card">'
    html += '<div class="sc-header"><span class="sc-name">Confianza</span><span class="sc-value">' + scoreK + '</span></div>'
    html += '<div class="sc-desc">\u00bfQu\u00e9 tan seguros estamos de que este paso tendr\u00e1 \u00e9xito seg\u00fan lo planeado? Escala: 0.6 (muy incierto) a 1.0 (casi seguro).</div>'
    html += '<div style="height:6px;"></div>'
    html += '<div class="sc-label">Clasificaci\u00f3n de este paso: <strong>' + esc(kLabel) + '</strong></div>'
    html += '</div>'

    // Flags
    html += '<div style="margin-top:12px;">'
    html += '<span class="scoring-flag ' + (isEmergency ? 'active' : 'inactive') + '">Emergencia: ' + (isEmergency ? 'S\u00ed' : 'No') + '</span>'
    html += '<span class="scoring-flag ' + (isExternalDep ? 'active' : 'inactive') + '">Dependencia Externa: ' + (isExternalDep ? 'S\u00ed' : 'No') + '</span>'
    html += '</div>'
    html += '<div class="section-body" style="margin-top:8px;font-size:10px;color:#64748b;">'
    html += '<strong>Emergencia</strong> &mdash; Las situaciones de emergencia verificadas reciben un multiplicador de puntuaci\u00f3n de 4&times;, d\u00e1ndoles m\u00e1xima prioridad en el algoritmo de asignaci\u00f3n.<br>'
    html += '<strong>Dependencia Externa</strong> &mdash; Los pasos que dependen de terceros (permisos, proveedores externos) reciben una penalizaci\u00f3n de riesgo, reflejando posibles sobrecostos/retrasos.'
    html += '</div>'

    html += '</body></html>'

    // ── 13. Write HTML to temp file ──
    var tmpDir = $os.tempDir()
    var timestamp = Date.now()
    var htmlPath = tmpDir + "/report_" + timestamp + ".html"
    var pdfPath = tmpDir + "/report_" + timestamp + ".pdf"
    var finalPdfPath = tmpDir + "/report_final_" + timestamp + ".pdf"

    try {
        $os.writeFile(htmlPath, html, 0o644)
    } catch (writeErr) {
        throw new BadRequestError("Failed to write temp HTML: " + writeErr)
    }

    // ── 14. Convert HTML to PDF with WeasyPrint ──
    try {
        var wpCmd = $os.cmd("weasyprint", htmlPath, pdfPath)
        wpCmd.run()
    } catch (wpErr) {
        try { $os.removeAll(htmlPath) } catch (e) {}
        throw new BadRequestError("WeasyPrint conversion failed: " + wpErr + ". Is weasyprint installed on the server?")
    }

    // ── 15. Merge proof PDFs with pdfunite (if any) ──
    var outputPdf = pdfPath
    if (proofPdfPaths.length > 0) {
        try {
            var uniteArgs = [pdfPath]
            for (var ppi = 0; ppi < proofPdfPaths.length; ppi++) {
                uniteArgs.push(proofPdfPaths[ppi].path)
            }
            uniteArgs.push(finalPdfPath)
            var uniteCmd = $os.cmd.apply(null, ["pdfunite"].concat(uniteArgs))
            uniteCmd.run()
            outputPdf = finalPdfPath
        } catch (uniteErr) {
            $app.logger().warn("StepReport: pdfunite failed, using report without merged proofs", "error", "" + uniteErr)
        }
    }

    // ── 16. Create pm_card_attachments record with the PDF file ──
    var attachmentId = ""
    try {
        var collection = $app.dao().findCollectionByNameOrId("pm_card_attachments")
        var record = new Record(collection)
        record.set("user", authRecord.getId())
        record.set("tier", tierId)
        record.set("name", "Informe_" + stepCode + ".pdf")
        record.set("attachment_type", "attachment")
        record.set("isAiReport", true)
        record.set("is_proof", false)

        $app.dao().saveRecord(record)
        attachmentId = record.getId()

        var authHeader = c.request().header.get("Authorization")
        var patchUrl = "http://127.0.0.1:8090/api/collections/pm_card_attachments/records/" + attachmentId
        var curlCmd = $os.cmd("curl", "-s", "-X", "PATCH", patchUrl,
            "-H", "Authorization: " + authHeader,
            "-F", "file=@" + outputPdf)
        curlCmd.run()
    } catch (saveErr) {
        throw new BadRequestError("Failed to save PDF attachment: " + saveErr)
    } finally {
        try { $os.removeAll(htmlPath) } catch (e) {}
        try { $os.removeAll(pdfPath) } catch (e) {}
        try { $os.removeAll(finalPdfPath) } catch (e) {}
        for (var cli = 0; cli < proofPdfPaths.length; cli++) {
            try { $os.removeAll(proofPdfPaths[cli].path) } catch (e) {}
        }
    }

    return c.json(200, { attachmentId: attachmentId })
})

// ─── Proof Document Generator ─────────────────────────────────────────
// POST /api/reports/proof-document
//   Body: { tierId: string }
//   Auth: required (logged-in user)
//   Flow: gather data → OpenAI → HTML → WeasyPrint → return PDF bytes
//   Returns: PDF file download (Confirmacion_XXXX-Y.pdf)
// ──────────────────────────────────────────────────────────────────────

routerAdd("POST", "/api/reports/proof-document", (c) => {
    var authRecord = c.get("authRecord")
    if (!authRecord) {
        throw new UnauthorizedError("Authentication required")
    }

    var body = $apis.requestInfo(c).data
    var tierId = "" + (body.tierId || "")
    if (!tierId) {
        throw new BadRequestError("tierId is required")
    }

    // ── 1. Fetch OpenAI API key + theme color ──
    var apiKey = ""
    var primaryColor = "#6b21a8"
    try {
        var settingsRecords = $app.dao().findRecordsByFilter("settings", "1=1", "", 1, 0)
        if (settingsRecords.length > 0) {
            apiKey = "" + (settingsRecords[0].get("openai_api_key") || "")
            var themeRaw = settingsRecords[0].get("theme")
            try {
                var ts = ""
                if (typeof themeRaw === "string") {
                    ts = themeRaw
                } else if (themeRaw && typeof themeRaw === "object") {
                    var arr = JSON.parse(JSON.stringify(themeRaw))
                    if (Array.isArray(arr) && arr.length > 0 && typeof arr[0] === "number") {
                        ts = String.fromCharCode.apply(null, arr)
                    } else {
                        ts = JSON.stringify(themeRaw)
                    }
                }
                var themeObj = JSON.parse(ts || "{}")
                if (themeObj.headerBg) primaryColor = "" + themeObj.headerBg
            } catch (e) {}
        }
    } catch (err) {
        $app.logger().error("ProofDoc: failed to read settings", "error", "" + err)
    }

    // ── 2. Fetch confirmation template from pm_settings ──
    var confirmationTemplate = "Yo ................................................... con c\u00e9dula de identidad personal (o pasaporte) n\u00famero ........................, actuando como persona responsable de la entrega de los servicios de ..........................., confirmo haber recibido los servicios y ayudas objeto de la iniciativa con c\u00f3digo de identificaci\u00f3n n\u00famero {STEP_CODE}."
    try {
        var pmSettingsRecords = $app.dao().findRecordsByFilter("pm_settings", "1=1", "", 1, 0)
        if (pmSettingsRecords.length > 0) {
            var tpl = "" + (pmSettingsRecords[0].get("proof_confirmation_template") || "")
            if (tpl.trim()) confirmationTemplate = tpl
        }
    } catch (err) {
        $app.logger().warn("ProofDoc: failed to read pm_settings", "error", "" + err)
    }

    // ── 3. Fetch tier ──
    var tier = null
    try {
        tier = $app.dao().findRecordById("tiers", tierId)
    } catch (err) {
        throw new BadRequestError("Tier not found: " + tierId)
    }

    var projectId = "" + (tier.get("project") || "")
    if (!projectId) {
        throw new BadRequestError("Tier has no project linked")
    }

    // ── 4. Fetch project ──
    var project = null
    try {
        project = $app.dao().findRecordById("projects", projectId)
    } catch (err) {
        throw new BadRequestError("Project not found: " + projectId)
    }

    // ── 5. Fetch cost types + transactions + labor (for Valor Ejecutado) ──
    var costTypes = []
    try {
        costTypes = $app.dao().findRecordsByFilter("cost_types", "1=1", "", 100, 0)
    } catch (err) {}

    var walletCatCostTypeMap = {}
    try {
        var walletCats = $app.dao().findRecordsByFilter("fm_wallet_categories", "1=1", "", 200, 0)
        for (var wci = 0; wci < walletCats.length; wci++) {
            walletCatCostTypeMap["" + walletCats[wci].getId()] = "" + (walletCats[wci].get("cost_type") || "")
        }
    } catch (err) {}

    var totalMonSpent = 0
    try {
        var txRecords = $app.dao().findRecordsByFilter(
            "fm_transactions",
            'gm_tier = "' + tierId + '" && type = "expense"',
            "", 200, 0
        )
        for (var txi = 0; txi < txRecords.length; txi++) {
            totalMonSpent += Math.abs(Number(txRecords[txi].get("amount")) || 0)
        }
    } catch (err) {}

    var inkindRate = Number(tier.get("verifiedInkindRate") || tier.get("inkindRate")) || 0
    var communityRate = Number(tier.get("verifiedCommunityRate") || tier.get("communityRate")) || 0
    var laborTotalLogged = 0
    try {
        var laborRecords = $app.dao().findRecordsByFilter(
            "fm_labor_logs",
            'tier = "' + tierId + '"',
            "", 200, 0
        )
        for (var lli = 0; lli < laborRecords.length; lli++) {
            var ll = laborRecords[lli]
            var lType = "" + (ll.get("type") || "")
            var lRate = Number(ll.get("rate")) || (lType === "inkind" ? inkindRate : communityRate)
            laborTotalLogged += (Number(ll.get("people")) || 0) * (Number(ll.get("hours")) || 0) * lRate
        }
    } catch (err) {}

    var valorEjecutado = totalMonSpent + laborTotalLogged

    // Planned values
    function goJsonToStr2(raw) {
        if (typeof raw === "string") return raw
        if (!raw || typeof raw !== "object") return ""
        var arr = JSON.parse(JSON.stringify(raw))
        if (Array.isArray(arr) && arr.length > 0 && typeof arr[0] === "number") {
            return String.fromCharCode.apply(null, arr)
        }
        return JSON.stringify(raw)
    }
    var plannedCosts = {}
    try { plannedCosts = JSON.parse(goJsonToStr2(tier.get("monetaryCosts")) || "{}") } catch (e) { plannedCosts = {} }
    var totalMonPlanned = 0
    for (var k in plannedCosts) totalMonPlanned += Number(plannedCosts[k]) || 0
    var plannedInkindTotal = Number(tier.get("inkindPeople") || 0) * Number(tier.get("inkindHours") || 0) * Number(tier.get("inkindRate") || 0)
    var plannedCommunityTotal = Number(tier.get("communityPeople") || 0) * Number(tier.get("communityHours") || 0) * Number(tier.get("communityRate") || 0)
    var valorPlanificado = totalMonPlanned + plannedInkindTotal + plannedCommunityTotal

    // ── 6. Parse tier data ──
    var stepLevel = "" + (tier.get("level") || "?")
    var intervention = "" + (tier.get("intervention") || "N/A")
    var stepCode = "" + (tier.get("step_code") || "")

    var projectTitle = "" + (project.get("title") || "Proyecto sin t\u00edtulo")
    var projectDescription = "" + (project.get("description") || "")
    projectDescription = projectDescription.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim()

    var totalSteps = 0
    var stepSummaries = []
    try {
        var allTiers = $app.dao().findRecordsByFilter("tiers", 'project = "' + projectId + '"', "level", 10, 0)
        totalSteps = allTiers.length
        for (var si = 0; si < allTiers.length; si++) {
            var st = allTiers[si]
            stepSummaries.push({
                level: Number(st.get("level")) || (si + 1),
                intervention: "" + (st.get("intervention") || ""),
                status: "" + (st.get("status") || "pending")
            })
        }
    } catch (e) { totalSteps = 0 }

    // ── 7. Call OpenAI for summary ──
    var aiSummary = projectDescription.substring(0, 300)
    if (apiKey) {
        try {
            var aiRes = $http.send({
                url: "https://api.openai.com/v1/chat/completions",
                method: "POST",
                headers: {
                    "content-type": "application/json",
                    "authorization": "Bearer " + apiKey
                },
                body: JSON.stringify({
                    model: "gpt-4o-mini",
                    temperature: 0.3,
                    max_tokens: 1500,
                    response_format: { type: "json_object" },
                    messages: [
                        {
                            role: "system",
                            content: "Eres un redactor experto de informes de proyectos para una ONG de desarrollo rural. " +
                                "Genera un resumen profesional. Responde SOLO con JSON v\u00e1lido con este campo: " +
                                '"projectSummary" (3-4 oraciones en espa\u00f1ol). Estructura: ' +
                                "1) Resume brevemente el proyecto seg\u00fan su descripci\u00f3n. " +
                                "2) Menciona cu\u00e1ntos pasos tiene el proyecto y describe brevemente qu\u00e9 hace cada uno. " +
                                "3) Indica el estado actual del proyecto. S\u00e9 conciso."
                        },
                        {
                            role: "user",
                            content: JSON.stringify({
                                projectTitle: projectTitle,
                                projectDescription: projectDescription.substring(0, 500),
                                stepLevel: stepLevel,
                                intervention: intervention,
                                totalSteps: totalSteps,
                                steps: stepSummaries
                            })
                        }
                    ]
                }),
                timeout: 60
            })
            if (aiRes.statusCode === 200 && aiRes.json && aiRes.json.choices && aiRes.json.choices.length > 0) {
                try {
                    var parsed = JSON.parse(aiRes.json.choices[0].message.content || "{}")
                    if (parsed.projectSummary) aiSummary = "" + parsed.projectSummary
                } catch (e) {}
            }
        } catch (aiErr) {
            $app.logger().warn("ProofDoc: OpenAI call failed", "error", "" + aiErr)
        }
    }

    // ── 8. Helper functions ──
    function formatDate(isoStr) {
        if (!isoStr) return "N/A"
        try {
            var str = ("" + isoStr).trim().replace(" ", "T")
            var d = new Date(str)
            if (isNaN(d.getTime())) return "" + isoStr
            var months = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"]
            return d.getDate() + " de " + months[d.getMonth()] + " de " + d.getFullYear()
        } catch (e) { return "" + isoStr }
    }
    function formatMoney(n) {
        return (Number(n) || 0).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",")
    }
    function esc(s) {
        return ("" + (s || "")).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")
    }

    var organizationName = "YOUR ORGANIZATION"
    var generatedDate = formatDate(new Date().toISOString())

    // Replace template placeholder
    var confirmationText = confirmationTemplate.replace(/\{STEP_CODE\}/g, stepCode)

    // ── 9. Build HTML ──
    var html = '<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8"><title>Confirmaci\u00f3n de Paso</title><style>'
    html += '@page{size:A4;margin:20mm 18mm 22mm 18mm;@bottom-center{content:element(page-footer);width:100%;}}*{margin:0;padding:0;box-sizing:border-box;}'
    html += 'body{font-family:"Segoe UI",Tahoma,Geneva,Verdana,sans-serif;font-size:11px;color:#1e293b;line-height:1.5;background:#fff;}'
    html += '.report-header{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid ' + primaryColor + ';padding-bottom:14px;margin-bottom:18px;}'
    html += '.report-header .org-name{font-size:9px;text-transform:uppercase;letter-spacing:1.5px;color:' + primaryColor + ';font-weight:700;margin-bottom:4px;}'
    html += '.report-header h1{font-size:20px;font-weight:800;color:#1e293b;margin-bottom:2px;}'
    html += '.report-header .subtitle{font-size:12px;color:#64748b;}'
    html += '.report-header .meta{text-align:right;font-size:10px;color:#64748b;}'
    html += '.report-header .meta .date{font-size:11px;font-weight:600;color:#1e293b;}'
    html += '.section{margin-bottom:22px;}'
    html += '.section-title{font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.8px;color:' + primaryColor + ';border-bottom:1px solid #e2e8f0;padding-bottom:4px;margin-bottom:8px;}'
    html += '.section-body{font-size:11px;color:#334155;line-height:1.6;}'
    html += '.info-table{width:100%;border-collapse:collapse;font-size:11px;margin-bottom:4px;}'
    html += '.info-table td{padding:3px 20px 3px 0;vertical-align:top;width:50%;}'
    html += '.info-table .label{color:#64748b;font-weight:600;font-size:10px;text-transform:uppercase;letter-spacing:.5px;}'
    html += '.info-table .value{color:#1e293b;}'
    html += '.page-footer{position:running(page-footer);border-top:1px solid #e2e8f0;padding-top:4px;}'
    html += '.page-footer table{width:100%;border-collapse:collapse;}'
    html += '.page-footer td{font-size:9px;color:#94a3b8;padding:0;vertical-align:middle;}'
    html += '.page-footer td.right{text-align:right;}'
    html += '.sig-table{width:100%;border-collapse:collapse;margin-top:30px;}'
    html += '.sig-table td{width:50%;vertical-align:top;padding:0 20px;}'
    html += '.sig-line{border-bottom:1px solid #64748b;margin-bottom:4px;height:30px;}'
    html += '.sig-label{font-size:10px;color:#64748b;font-weight:600;margin-bottom:20px;}'
    html += '</style></head><body>'

    // Header
    html += '<div class="report-header"><div>'
    html += '<div class="org-name">' + esc(organizationName) + '</div>'
    html += '<h1>' + esc(projectTitle) + '</h1>'
    html += '<div class="subtitle">Confirmaci\u00f3n de Paso &mdash; Paso ' + esc(stepLevel) + '</div>'
    html += '</div><div class="meta">'
    html += '<div class="date">' + esc(generatedDate) + '</div>'
    html += '<div>Your Location</div>'
    html += '</div></div>'

    // Project Summary
    html += '<div class="section"><div class="section-title">Resumen del Proyecto</div>'
    html += '<div class="section-body">' + esc(aiSummary) + '</div></div>'

    // Step Details
    html += '<div class="section"><div class="section-title">Detalles del Paso</div>'
    html += '<table class="info-table"><tr>'
    html += '<td><span class="label">Paso</span><br><span class="value">' + esc(stepLevel) + ' de ' + totalSteps + '</span></td>'
    html += '<td><span class="label">Intervenci\u00f3n</span><br><span class="value">' + esc(intervention) + '</span></td>'
    html += '</tr><tr>'
    html += '<td><span class="label">Estado</span><br><span class="value">Completado</span></td>'
    html += '<td><span class="label">C\u00f3digo del Paso</span><br><span class="value">' + esc(stepCode) + '</span></td>'
    html += '</tr><tr>'
    html += '<td><span class="label">Valor Planificado</span><br><span class="value">$' + formatMoney(valorPlanificado) + '</span></td>'
    html += '<td><span class="label">Valor Ejecutado</span><br><span class="value">$' + formatMoney(valorEjecutado) + '</span></td>'
    html += '</tr></table></div>'

    // Confirmation section
    html += '<div class="section"><div class="section-title">Confirmaci\u00f3n</div>'
    html += '<div class="section-body" style="margin-bottom:6px;">Valor total ejecutado por la ONG: <strong>$' + formatMoney(valorEjecutado) + '</strong></div>'
    html += '<div class="section-body" style="line-height:1.8;">' + esc(confirmationText) + '</div>'

    // Signature blocks — two columns
    html += '<table class="sig-table"><tr>'
    html += '<td>'
    html += '<div class="sig-line"></div><div class="sig-label">Nombre Completo</div>'
    html += '<div class="sig-line"></div><div class="sig-label">Firma</div>'
    html += '<div class="sig-line"></div><div class="sig-label">Fecha</div>'
    html += '</td>'
    html += '<td>'
    html += '<div class="sig-line"></div><div class="sig-label">Nombre Completo</div>'
    html += '<div class="sig-line"></div><div class="sig-label">Firma</div>'
    html += '<div class="sig-line"></div><div class="sig-label">Fecha</div>'
    html += '</td>'
    html += '</tr></table></div>'

    // Footer
    html += '<div class="page-footer"><table><tr><td>Generado el ' + esc(generatedDate) + '</td><td class="right">' + esc(organizationName) + '</td></tr></table></div>'

    html += '</body></html>'

    // ── 10. Convert HTML → PDF with WeasyPrint ──
    var tmpDir = $os.tempDir()
    var ts = Date.now()
    var htmlPath = tmpDir + "/proof_" + ts + ".html"
    var pdfPath = tmpDir + "/proof_" + ts + ".pdf"

    try {
        $os.writeFile(htmlPath, html, 0o644)
    } catch (writeErr) {
        throw new BadRequestError("Failed to write HTML: " + writeErr)
    }

    try {
        $os.cmd("weasyprint", htmlPath, pdfPath).run()
    } catch (wpErr) {
        try { $os.removeAll(htmlPath) } catch (e) {}
        throw new BadRequestError("WeasyPrint conversion failed: " + wpErr)
    }

    // ── 11. Read PDF and return as download ──
    try {
        var pdfBytes = $os.readFile(pdfPath)
        var filename = "Confirmacion_" + stepCode + ".pdf"
        c.response().header().set("Content-Type", "application/pdf")
        c.response().header().set("Content-Disposition", 'attachment; filename="' + filename + '"')
        c.response().write(pdfBytes)
    } catch (readErr) {
        throw new BadRequestError("Failed to read PDF: " + readErr)
    } finally {
        try { $os.removeAll(htmlPath) } catch (e) {}
        try { $os.removeAll(pdfPath) } catch (e) {}
    }

    return null
})
