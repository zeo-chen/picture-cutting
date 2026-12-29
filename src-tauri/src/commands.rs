use crate::domain::ImageInfo;
use crate::export::{export_with_boxes, CropBox, ExportRequest, ExportedFile};
use crate::image_probe::probe_image;
use crate::preview::generate_preview;
use base64::Engine;
use image::codecs::png::PngEncoder;
use image::{ColorType, ImageEncoder};
use serde::Serialize;
use std::path::PathBuf;

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PreviewDto {
    pub data_url: String,
    pub width: u32,
    pub height: u32,
}

#[tauri::command]
pub async fn probe_images(paths: Vec<PathBuf>) -> Result<Vec<ImageInfo>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        paths
            .iter()
            .map(|path| {
                probe_image(path)
                    .map_err(|error| format!("无法读取图片 {}：{error}", path.display()))
            })
            .collect()
    })
    .await
    .map_err(|error| format!("读取图片任务失败：{error}"))?
}

#[tauri::command]
pub async fn create_preview(path: PathBuf, max_edge: u32) -> Result<PreviewDto, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let preview =
            generate_preview(&path, max_edge).map_err(|error| format!("无法生成预览：{error}"))?;
        let mut png_bytes = Vec::new();
        PngEncoder::new(&mut png_bytes)
            .write_image(
                &preview.rgba,
                preview.width,
                preview.height,
                ColorType::Rgba8.into(),
            )
            .map_err(|error| format!("无法编码预览：{error}"))?;

        Ok(PreviewDto {
            data_url: format!(
                "data:image/png;base64,{}",
                base64::engine::general_purpose::STANDARD.encode(png_bytes)
            ),
            width: preview.width,
            height: preview.height,
        })
    })
    .await
    .map_err(|error| format!("生成预览任务失败：{error}"))?
}

#[tauri::command]
pub async fn export_image(request: ExportRequest, boxes: Option<Vec<CropBox>>) -> Result<Vec<ExportedFile>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        export_with_boxes(&request, boxes.as_deref()).map_err(|error| format!("导出失败：{error}"))
    })
    .await
    .map_err(|error| format!("导出任务失败：{error}"))?
}

#[derive(Serialize)]
pub struct ScanResult {
    images: Vec<ImageInfo>,
    errors: Vec<String>,
}

#[tauri::command]
pub async fn scan_images(paths: Vec<PathBuf>, recursive: bool) -> Result<ScanResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut result = ScanResult { images: vec![], errors: vec![] };
        let mut pending = paths;
        let mut seen = std::collections::HashSet::new();
        while let Some(path) = pending.pop() {
            if path.is_symlink() || !seen.insert(path.clone()) {
                continue;
            }
            if path.is_dir() {
                if path.file_name().is_some_and(|s| s.to_string_lossy().ends_with("_切图")) {
                    continue;
                }
                match std::fs::read_dir(&path) {
                    Ok(entries) => {
                        for entry in entries {
                            let entry = match entry {
                                Ok(e) => e,
                                Err(e) => { result.errors.push(e.to_string()); continue; }
                            };
                            let child = entry.path();
                            if !entry.file_name().to_string_lossy().starts_with('.')
                                && (recursive || !child.is_dir()) {
                                pending.push(child);
                            }
                        }
                    }
                    Err(e) => result.errors.push(format!("{}: {e}", path.display())),
                }
            } else if path.is_file() && path.extension().is_some_and(|ext| {
                matches!(ext.to_string_lossy().to_ascii_lowercase().as_str(), "jpg"|"jpeg"|"png"|"webp")
            }) {
                match probe_image(&path) {
                    Ok(info) => result.images.push(info),
                    Err(e) => result.errors.push(format!("{}: {e}", path.display())),
                }
            }
        }
        result.images.sort_by(|a,b| a.path.cmp(&b.path));
        result
    }).await.map_err(|e| e.to_string())
}
