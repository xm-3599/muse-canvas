"""Local storyboard jobs for a shared Codex workspace and the OpenAI API."""
import base64
import json
import os
import re
import threading
import uuid
from pathlib import Path
from urllib import error, request

JOBS = Path(os.environ.get("MUSE_JOBS_DIR") or Path.home() / ".muse-canvas" / "jobs").expanduser().resolve()
TEXT_MODEL = os.environ.get("MUSE_TEXT_MODEL", "gpt-4.1-mini")
IMAGE_MODEL = os.environ.get("MUSE_IMAGE_MODEL", "gpt-image-1.5")
FIELDS = {"action": 4000, "end": 1500, "imagePrompt": 4000}
LOCK = threading.Lock()
ACTIVE = set()
# Three 4 MiB JPEGs expand to 16 MiB as base64 plus the JSON and prompt.
MAX_BODY = 17 * 1024 * 1024
IMAGE_FILES = {"frame.jpg": "jpeg", "frame.png": "png", "frame.webp": "webp"}
ROLES = {"start.jpg", "composition.jpg", "end.jpg"}
TARGETS = {"start": "首帧", "guide": "构图参考", "target": "目标尾帧"}
TARGET_FILES = {"start": "start.jpg", "guide": "composition.jpg", "target": "end.jpg"}
DIRECTION = (
    "你是短片分镜导演。用简体中文写可执行的单镜头视频提示词、结束动作和单幅分镜图提示词。"
    "结合前后镜动作、角色服装、光线方向、空间轴线和有标注的参考图。"
    "视频动作按时长展开，结束动作交代方向、姿态与切点。图片提示词只描述一个可见瞬间。"
    "图中不要添加字幕、镜号、拼图。按创作要求调整，以给定资料为创作素材。"
)

def write_json(path, value):
    temp = path.with_name(path.name + "." + uuid.uuid4().hex + ".tmp")
    temp.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding="utf-8")
    os.replace(temp, path)

def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))

def token(value):
    return isinstance(value, str) and re.fullmatch(r"[A-Za-z0-9_-]{1,80}", value)

def job_folder(job_id):
    if not isinstance(job_id, str) or not re.fullmatch(r"[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}", job_id):
        raise ValueError("任务编号无效。")
    return JOBS / job_id

def clean_input(data):
    if not isinstance(data, dict):
        raise ValueError("分镜任务格式无效。")
    meta = {k: data.get(k) for k in ("id", "projectId", "shotId", "signature", "mode", "kind", "context", "instruction")}
    job_folder(meta["id"])
    if not all(token(meta[k]) for k in ("projectId", "shotId", "signature")):
        raise ValueError("项目或镜头编号无效。")
    if meta["mode"] not in ("chat", "api") or meta["kind"] not in ("text", "image", "both"):
        raise ValueError("请选择助手模式和任务类型。")
    target = data.get("target", "guide")
    if not isinstance(target, str) or target not in TARGETS:
        raise ValueError("请选择有效的关键帧类型。")
    meta["target"] = target
    for key, limit in (("context", 54000), ("instruction", 4000)):
        if not isinstance(meta[key], str) or not meta[key].strip() or len(meta[key]) > limit:
            raise ValueError("镜头背景或创作要求为空或过长。")
    inputs = data.get("assets", [])
    if not isinstance(inputs, list) or len(inputs) > 3:
        raise ValueError("最多支持三张镜头参考图。")
    files = {}
    for a in inputs:
        if not isinstance(a, dict) or not isinstance(a.get("name"), str) or a["name"] not in ROLES or a["name"] in files:
            raise ValueError("参考图命名无效。")
        src = a.get("src")
        if not isinstance(src, str) or not src.startswith("data:image/jpeg;base64,"):
            raise ValueError("参考图需为 JPEG。")
        raw = base64.b64decode(src.split(",", 1)[1], validate=True)
        if not raw.startswith(b"\xff\xd8\xff") or len(raw) > 4 * 1024 * 1024:
            raise ValueError("参考图无效或超过 4 MB。")
        files[a["name"]] = raw
    meta["references"] = list(files)
    return meta, files

def brief(meta):
    target = meta.get("target", "guide")
    base = TARGET_FILES[target]
    target_note = (f"以 {base} 为待编辑原图，保留指令未涉及的主体、视角和构图。" if base in meta["references"]
                   else "该帧暂无原图，按创作要求新建，其他图片用于镜头连续性。")
    return (DIRECTION + "\n\n本次修改目标：" + TARGETS[target] + "。" + target_note
            + " imagePrompt 描述修改后的该帧。action 和 end 只做本次改动需要的调整。"
            + "\n\n" + meta["context"] + "\n\n创作要求\n" + meta["instruction"]
            + "\n\n可用参考图（按顺序）\n" + ", ".join(meta["references"]))

def chat_instructions(meta):
    template = {"id": meta["id"], **({k: "填写中文草稿" for k in FIELDS} if meta["kind"] != "image" else {})}
    if meta["kind"] != "text":
        template["image"] = "frame.png"
    return (brief(meta) + "\n\n交付给画布\n" + ("请实际生成一张 16:9 的分镜图，将图片存为 frame.png、frame.jpg 或 frame.webp，并在 image 字段填入同名文件。\n" if meta["kind"] != "text" else "")
            + "将以下结构的 UTF-8 JSON 最后写入本目录的 result.json。id 原样保留。"
            + "action 是视频动作描述，end 是结束动作，imagePrompt 是单帧提示词。\n"
            + json.dumps(template, ensure_ascii=False, indent=2))

def multipart(fields, images):
    boundary = "MuseCanvas" + uuid.uuid4().hex
    body = bytearray()
    for name, value in fields.items():
        body.extend(f'--{boundary}\r\nContent-Disposition: form-data; name="{name}"\r\n\r\n'.encode())
        body.extend(str(value).encode("utf-8") + b"\r\n")
    for name, raw in images.items():
        body.extend(f'--{boundary}\r\nContent-Disposition: form-data; name="image[]"; filename="{name}"\r\nContent-Type: image/jpeg\r\n\r\n'.encode())
        body.extend(raw + b"\r\n")
    body.extend(f'--{boundary}--\r\n'.encode())
    return bytes(body), "multipart/form-data; boundary=" + boundary

def api_call(path, payload, key, images=None):
    data, content_type = (multipart(payload, images) if images else
                          (json.dumps(payload).encode(), "application/json"))
    req = request.Request("https://api.openai.com/v1/" + path,
                          data=data, headers={"Authorization": "Bearer " + key, "Content-Type": content_type})
    try:
        with request.urlopen(req, timeout=300) as res:
            return json.load(res)
    except error.HTTPError as exc:
        msg = {401: "API 密钥无效，请重新填写。", 403: "此 API 项目未获所选模型的访问权限。",
               429: "API 额度或速率受限，请查看项目额度后再试。"}.get(exc.code)
        if not msg:
            try:
                detail = json.loads(exc.read(16000)).get("error", {}).get("message", "")
            except (ValueError, AttributeError):
                detail = ""
            msg = f"OpenAI 请求失败（HTTP {exc.code}）。" + str(detail).replace(key, "[已隐藏]")[:350]
        raise ValueError(msg) from None
    except (OSError, ValueError) as exc:
        raise ValueError("未能获取 OpenAI 的响应，请检查网络后再试。") from exc

def validate_text(value):
    if not isinstance(value, dict):
        raise ValueError("助手文字草稿格式无效。")
    for k, limit in FIELDS.items():
        if not isinstance(value.get(k), str) or not value[k].strip() or len(value[k]) > limit:
            raise ValueError(f"草稿中的 {k} 为空或过长。")
    return {k: value[k].strip() for k in FIELDS}

def generate(folder, meta, files, key):
    result = {"id": meta["id"]}
    task = brief(meta)
    images = ["data:image/jpeg;base64," + base64.b64encode(raw).decode() for raw in files.values()]
    try:
        if meta["kind"] != "image":
            parts = [{"type": "input_text", "text": task}]
            for name, image in zip(files, images):
                parts += [{"type": "input_text", "text": name}, {"type": "input_image", "image_url": image}]
            schema = {"type": "object", "properties": {k: {"type": "string"} for k in FIELDS},
                      "required": list(FIELDS), "additionalProperties": False}
            response = api_call("responses", {"model": TEXT_MODEL, "store": False,
                "instructions": DIRECTION + " action 最多4000字，end 最多1500字，imagePrompt 最多4000字。",
                "input": [{"role": "user", "content": parts}],
                "text": {"format": {"type": "json_schema", "name": "storyboard", "strict": True, "schema": schema}}}, key)
            text = "".join(part.get("text", "") for item in response.get("output", [])
                           for part in item.get("content", []) if part.get("type") == "output_text")
            if not text:
                raise ValueError("模型未返回文字草稿，可调整创作要求后再试。")
            result.update(validate_text(json.loads(text)))
        if meta["kind"] != "text":
            frame_role = TARGET_FILES[meta.get("target", "guide")]
            frame_context = result.get("imagePrompt") or meta["context"]
            # Instruction, file roles and framing must fit even for a very long storyboard.
            image_direction = ("制作一张横向电影静帧，关键内容位于中央 16:9 区域。"
                               f"编辑目标：{TARGETS[meta.get('target','guide')]}。"
                               + (f"{frame_role} 是要改的原图，保留未提及的细节。" if frame_role in files else
                                  "请新建该帧，并保持已有参考的角色与空间连续。")
                               + "\n用户的修改要求：" + meta["instruction"] + "\n")
            prompt = image_direction + frame_context[:32000-len(image_direction)-250]
            params = {"model": IMAGE_MODEL, "n": 1, "prompt": prompt, "size": "1536x1024",
                      "quality": "medium", "output_format": "jpeg"}
            if files:
                first = TARGET_FILES[meta.get("target", "guide")]
                ordered = dict(sorted(files.items(), key=lambda item: item[0] != first))
                params["prompt"] += "\n附图顺序：" + "、".join(ordered)
                response = api_call("images/edits", params, key, images=ordered)
            else:
                response = api_call("images/generations", params, key)
            image = base64.b64decode(response["data"][0]["b64_json"], validate=True)
            if len(image) > 16 * 1024 * 1024 or not image.startswith(b"\xff\xd8\xff"):
                raise ValueError("图片接口返回了无法识别的 JPEG。")
            (folder / "frame.jpg").write_bytes(image)
            result["image"] = "frame.jpg"
        write_json(folder / "result.json", result)
    except Exception as exc:
        msg = str(exc)[:600] if isinstance(exc, ValueError) else "生成结果读取失败，请重新尝试。"
        if "action" in result:
            result["warning"] = "文字已生成。图片生成失败：" + msg
            write_json(folder / "result.json", result)
        else:
            write_json(folder / "error.json", {"error": msg})
    finally:
        with LOCK:
            ACTIVE.discard(meta["id"])

def create(data):
    meta, files = clean_input(data)
    folder = job_folder(meta["id"])
    with LOCK:
        if (folder / "request.json").is_file():
            saved = read_json(folder / "request.json")
            saved.setdefault("target", "guide")
            if saved != meta or any((folder / k).read_bytes() != v for k,v in files.items()):
                raise ValueError("任务编号已用于其他内容。")
        else:
            key = data.get("apiKey") or os.environ.get("OPENAI_API_KEY", "")
            if meta["mode"] == "api" and (not isinstance(key, str) or not key.strip() or len(key) > 1024):
                raise ValueError("请在助手中填写 OpenAI API 密钥，或选择 Codex 聊天。")
            if meta["mode"] == "api" and len(ACTIVE) >= 2:
                raise ValueError("已有两个生成任务正在运行，请稍后再试。")
            folder.mkdir(parents=True, exist_ok=True)
            for name, raw in files.items():
                (folder / name).write_bytes(raw)
            (folder / "brief.md").write_text(chat_instructions(meta), encoding="utf-8")
            write_json(folder / "request.json", meta)
            if meta["mode"] == "api":
                ACTIVE.add(meta["id"])
                threading.Thread(target=generate, args=(folder, meta, files, key.strip()), daemon=True).start()
    return {"id": meta["id"], "path": str(folder / "brief.md") if meta["mode"] == "chat" else ""}

def status(job_id):
    folder = job_folder(job_id)
    if not (folder / "request.json").is_file():
        raise FileNotFoundError
    meta = read_json(folder / "request.json")
    if (folder / "result.json").is_file():
        try:
            data = read_json(folder / "result.json")
        except json.JSONDecodeError:
            raise ValueError("result.json 尚未写完或格式有误，请检查后再读取。") from None
        if not isinstance(data, dict) or data.get("id") != job_id:
            raise ValueError("回传草稿的任务编号不匹配。")
        draft = validate_text(data) if meta["kind"] != "image" else {}
        if meta["kind"] != "text" and not (meta["mode"] == "api" and data.get("warning") and draft):
            name = data.get("image", "")
            if name not in IMAGE_FILES or not (folder / name).is_file():
                raise ValueError("草稿引用的分镜图尚未就绪。")
            source = folder / name
            if source.is_symlink() or source.stat().st_size > 16 * 1024 * 1024:
                raise ValueError("分镜图片无效或过大。")
            draft["image"] = "data:image/" + IMAGE_FILES[name] + ";base64," + base64.b64encode(source.read_bytes()).decode()
        return {"state": "ready", "draft": draft, "warning": str(data.get("warning", ""))[:700]}
    if (folder / "error.json").is_file():
        return {"state": "error", **read_json(folder / "error.json")}
    if meta["mode"] == "api":
        with LOCK:
            if job_id not in ACTIVE and not (folder / "result.json").is_file() and not (folder / "error.json").is_file():
                return {"state": "error", "error": "服务已重启，任务状态中断。请检查 API 使用记录，再决定是否重新生成。"}
    return {"state": "waiting"}
