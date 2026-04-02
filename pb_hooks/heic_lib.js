// Shared HEIC → JPEG conversion helper for PB hooks (goja isolation workaround)

function convertHeicToJpeg(app, record, collection) {
    var fileName = "" + (record.getString("file") || "")
    if (!fileName) return

    var lower = fileName.toLowerCase()
    if (!lower.endsWith(".heic") && !lower.endsWith(".heif")) return

    var recordId = record.getId()
    var colId = collection.getId()

    app.logger().info("HEIC convert: starting", "file", fileName, "record", recordId)

    var jpegName = fileName.replace(/\.(heic|heif)$/i, ".jpg")
    var tmpDir = $os.tempDir()
    var srcPath = tmpDir + "/heic_src_" + $security.randomString(10) + "_" + fileName.replace(/[^a-zA-Z0-9._-]/g, "_")
    var dstPath = tmpDir + "/heic_dst_" + $security.randomString(10) + "_" + jpegName

    var appUrl = "" + (app.settings().meta.appUrl || "http://127.0.0.1:8090")
    var fileUrl = appUrl + "/api/files/" + colId + "/" + recordId + "/" + fileName

    try {
        $os.cmd("curl", "-sS", "-L", "-o", srcPath, "--max-time", "60", fileUrl).run()
    } catch (dlErr) {
        app.logger().error("HEIC convert: download failed", "url", fileUrl, "error", "" + dlErr)
        return
    }

    try {
        var srcBytes = $os.readFile(srcPath)
        if (!srcBytes || srcBytes.length === 0) {
            app.logger().error("HEIC convert: downloaded file is empty", "file", fileName)
            try { $os.remove(srcPath) } catch (e) {}
            return
        }
    } catch (readErr) {
        app.logger().error("HEIC convert: cannot read downloaded file", "error", "" + readErr)
        return
    }

    try {
        $os.cmd("convert", srcPath, "-auto-orient", "-quality", "90", dstPath).run()
    } catch (convErr) {
        app.logger().error("HEIC convert: ImageMagick convert failed", "file", fileName, "error", "" + convErr)
        try { $os.remove(srcPath) } catch (e) {}
        return
    }

    try {
        var jpegBytes = $os.readFile(dstPath)
        if (!jpegBytes || jpegBytes.length === 0) {
            app.logger().error("HEIC convert: output JPEG is empty", "file", fileName)
            return
        }

        // Upload the JPEG via filesystem, then update the record directly
        var fsys = app.newFilesystem()
        try {
            var fileKey = colId + "/" + recordId + "/" + jpegName
            var oldFileKey = colId + "/" + recordId + "/" + fileName

            // Upload the new JPEG
            fsys.upload(jpegBytes, fileKey)

            // Delete the old HEIC
            try { fsys.delete(oldFileKey) } catch (delErr) {
                app.logger().warn("HEIC convert: old file delete failed", "key", oldFileKey, "error", "" + delErr)
            }
        } finally {
            fsys.close()
        }

        // Update the record's file field to point to the new JPEG filename
        var freshRecord = app.dao().findRecordById(colId, recordId)
        freshRecord.set("file", jpegName)

        var currentName = "" + (freshRecord.getString("name") || "")
        if (currentName.toLowerCase().endsWith(".heic") || currentName.toLowerCase().endsWith(".heif")) {
            freshRecord.set("name", currentName.replace(/\.(heic|heif)$/i, ".jpg"))
        }

        app.dao().saveRecord(freshRecord)

        app.logger().info("HEIC converted to JPEG", "record", recordId, "original", fileName, "converted", jpegName, "size", "" + jpegBytes.length)
    } catch (saveErr) {
        app.logger().error("HEIC convert: save failed", "file", fileName, "error", "" + saveErr)
    } finally {
        try { $os.remove(srcPath) } catch (e) {}
        try { $os.remove(dstPath) } catch (e) {}
    }
}

module.exports = { convertHeicToJpeg: convertHeicToJpeg }
