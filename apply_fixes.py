import os
import uuid
import re

with open("app.py", "r", encoding="utf-8") as f:
    content = f.read()

# 1. Imports
content = content.replace(
    "from fastapi import FastAPI, HTTPException, BackgroundTasks, Request, UploadFile, File, Form, Request\nfrom fastapi.responses import StreamingResponse, JSONResponse\nfrom fastapi.middleware.cors import CORSMiddleware",
    "from fastapi import FastAPI, HTTPException, BackgroundTasks, Request, UploadFile, File, Form\nfrom fastapi.responses import StreamingResponse, JSONResponse\nfrom fastapi.middleware.cors import CORSMiddleware\nfrom contextlib import asynccontextmanager"
)

# 2. Lifespan
content = content.replace(
    """app = FastAPI(
    title="Lumina Local AI Assistant",
    description="Çok motorlu, yerel + bulut LLM yönetim platformu.",
    version="2.0.0"
)""",
    """@asynccontextmanager
async def lifespan(app: FastAPI):
    logger.info("Uygulama başlatılıyor...")
    try:
        SemanticCacheManager.get_instance()
        RAGManager.get_instance()
        logger.info("Tüm bileşenler hazır.")
    except Exception as e:
        logger.error(f"Startup hatası: {e}")
    yield
    logger.info("Uygulama kapatılıyor...")

app = FastAPI(
    title="Lumina Local AI Assistant",
    description="Çok motorlu, yerel + bulut LLM yönetim platformu.",
    version="3.0.0",
    lifespan=lifespan
)"""
)

# 3. Remove on_event
content = content.replace(
    """@app.on_event("startup")
async def startup_event():
    logger.info("Uygulama başlatılıyor...")
    try:
        SemanticCacheManager.get_instance()
        RAGManager.get_instance()
        logger.info("Tüm bileşenler hazır.")
    except Exception as e:
        logger.error(f"Startup hatası: {e}")

@app.on_event("shutdown")
async def shutdown_event():
    logger.info("Uygulama kapatılıyor...")""",
    ""
)

# 4. _session_identity
content = content.replace(
    """    user_id = session_manager.user_id_from_token(token)
    if not user_id:
        raise HTTPException(status_code=401, detail="Oturum geçmişi için giriş yapmalısınız.")
    return user_id, token""",
    """    user_id = session_manager.user_id_from_token(token)
    if not user_id:
        return f"guest_{uuid.uuid4().hex[:8]}", ""
    return user_id, token"""
)

# 5. Mem0 get_context
content = content.replace(
    """        mem_context = mem0_manager.get_context(last_user_msg["content"], user_id=request.user_id or "default_user")""",
    """        loop = asyncio.get_running_loop()
        mem_context = await loop.run_in_executor(None, lambda: mem0_manager.get_context(last_user_msg["content"], user_id=request.user_id or "default_user"))"""
)

# 6. RAG query
content = content.replace(
    """            rag_context = rag_manager.query(last_user_msg["content"], user_id=request.user_id or "default_user")""",
    """            loop = asyncio.get_running_loop()
            rag_context = await loop.run_in_executor(None, lambda: rag_manager.query(last_user_msg["content"], user_id=request.user_id or "default_user"))"""
)

# 7. CouncilManager sync_council
content = content.replace(
    """        if request.is_council_mode and request.council_members and request.judge_model:
            response_text = CouncilManager.sync_council(
                router=router,
                messages=dict_messages,
                council_members=request.council_members,
                judge_model=request.judge_model,
                max_tokens=request.max_tokens,
                temperature=request.temperature
            )""",
    """        if request.is_council_mode and request.council_members and request.judge_model:
            loop = asyncio.get_running_loop()
            response_text = await loop.run_in_executor(None, lambda: CouncilManager.sync_council(
                router=router,
                messages=dict_messages,
                council_members=request.council_members,
                judge_model=request.judge_model,
                max_tokens=request.max_tokens,
                temperature=request.temperature
            ))"""
)

# 8. Session Save in /api/chat
chat_session_save = """        # Session management
        if request.session_id:
            session_id = request.session_id
            if not session_manager.add_interaction(session_id, last_user_content, response_text, user_id=user_id, model_name=request.model_name, access_token=access_token):
                raise HTTPException(status_code=404, detail="Oturum bulunamadı veya seçili modele ait değil.")
        else:
            title = last_user_content[:40] + "..." if len(last_user_content) > 40 else last_user_content
            if not title.strip():
                title = "Yeni Sohbet"
            
            session_model = request.model_name
            if request.is_council_mode and request.judge_model:
                session_model = "Council: " + request.judge_model
            session_id = session_manager.create_session(session_model, title, last_user_content, response_text, user_id=user_id, access_token=access_token)
            if not session_id:
                raise HTTPException(status_code=500, detail="Oturum kaydedilemedi.")"""

chat_session_save_new = """        # Session management
        loop = asyncio.get_running_loop()
        if request.session_id and not user_id.startswith("guest_"):
            session_id = request.session_id
            success = await loop.run_in_executor(None, lambda: session_manager.add_interaction(session_id, last_user_content, response_text, user_id=user_id, model_name=request.model_name, access_token=access_token))
            if not success:
                raise HTTPException(status_code=404, detail="Oturum bulunamadı veya seçili modele ait değil.")
        elif not user_id.startswith("guest_"):
            title = last_user_content[:40] + "..." if len(last_user_content) > 40 else last_user_content
            if not title.strip():
                title = "Yeni Sohbet"
            
            session_model = request.model_name
            if request.is_council_mode and request.judge_model:
                session_model = "Council: " + request.judge_model
            session_id = await loop.run_in_executor(None, lambda: session_manager.create_session(session_model, title, last_user_content, response_text, user_id=user_id, access_token=access_token))
            if not session_id:
                raise HTTPException(status_code=500, detail="Oturum kaydedilemedi.")
        else:
            session_id = request.session_id or f"guest_sess_{uuid.uuid4().hex[:8]}\""""

content = content.replace(chat_session_save, chat_session_save_new)


# 9. SemanticCache check_cache
content = content.replace(
    """                cached_response = SemanticCacheManager.get_instance().check_cache(last_user_content, request.model_name)""",
    """                cached_response = await SemanticCacheManager.get_instance().check_cache(last_user_content, request.model_name)"""
)


# 10. Streaming image_mode & cached stream bug
stream_cached_bug = """            if cached_response:
                words = cached_response.split(" ")
                for i in range(0, len(words), 3):
                    chunk = " ".join(words[i:i+3]) + " "
                    full_response += chunk
                    yield f"data: {json.dumps({'chunk': chunk, 'done': False})}\\n\\n"
                    await asyncio.sleep(0.01)"""
stream_cached_new = """            if cached_response:
                full_response = cached_response
                if request.image_mode:
                    yield f"data: {json.dumps({'chunk': full_response, 'done': False})}\\n\\n"
                else:
                    words = cached_response.split(" ")
                    for i in range(0, len(words), 3):
                        chunk = " ".join(words[i:i+3]) + " "
                        yield f"data: {json.dumps({'chunk': chunk, 'done': False})}\\n\\n"
                        await asyncio.sleep(0.01)"""
content = content.replace(stream_cached_bug, stream_cached_new)

stream_image_mode_bug = """                    if request.image_mode:
                        # Görüntü modunda stream simülasyonu kapalı
                        full_response = await _process_image_mode(full_response)
                        yield f"data: {json.dumps({'chunk': full_response, 'done': False})}\\n\\n"
                    else:
                        # Simulate streaming for better UX
                        words = fallback_response.split(" ")
                        for i in range(0, len(words), 3):
                            chunk = " ".join(words[i:i+3]) + " "
                            yield f"data: {json.dumps({'chunk': chunk, 'done': False})}\\n\\n"
                            await asyncio.sleep(0.01)
                        
                if is_cacheable and last_user_content and full_response:
                    background_tasks.add_task(
                        SemanticCacheManager.get_instance().add_to_cache,
                        last_user_content,
                        full_response,
                        request.model_name
                    )

            if request.image_mode:
                # Görüntü modunda önceki streamlenen chunk'ları önemsemiyoruz,
                # çünkü zaten prompt text'i yield etmemeliydik, ancak yukarıdaki mantıkta is_cacheable veya fallback
                # olarak stream simüle edildiğinde text gidebilir. Aslında image_mode'da stream kapalı olsa daha iyi.
                # Burada sadece son url'yi gönderiyoruz.
                full_response = await _process_image_mode(full_response)
                yield f"data: {json.dumps({'chunk': full_response, 'done': False})}\\n\\n" """

stream_image_mode_new = """                    if request.image_mode:
                        full_response = await _process_image_mode(full_response)
                        yield f"data: {json.dumps({'chunk': full_response, 'done': False})}\\n\\n"
                    else:
                        words = fallback_response.split(" ")
                        for i in range(0, len(words), 3):
                            chunk = " ".join(words[i:i+3]) + " "
                            yield f"data: {json.dumps({'chunk': chunk, 'done': False})}\\n\\n"
                            await asyncio.sleep(0.01)
                        
                if is_cacheable and last_user_content and full_response:
                    background_tasks.add_task(
                        SemanticCacheManager.get_instance().add_to_cache,
                        last_user_content,
                        full_response,
                        request.model_name
                    )"""

content = content.replace(stream_image_mode_bug, stream_image_mode_new)

# 11. Stream session save
stream_session_save = """            # Session save (Normal Stream)
            if request.session_id:
                session_id = request.session_id
                if not session_manager.add_interaction(session_id, last_user_content, full_response, user_id=user_id, model_name=request.model_name, access_token=access_token):
                    raise RuntimeError("Oturum bulunamadı veya seçili modele ait değil.")
            else:
                title_guess = last_user_content[:30] + "..." if last_user_content else "Yeni Oturum"
                session_id = session_manager.create_session(request.model_name, title_guess, last_user_content, full_response, user_id=user_id, access_token=access_token)
                if not session_id:
                    raise RuntimeError("Oturum kaydedilemedi.")"""

stream_session_save_new = """            # Session save (Normal Stream)
            loop = asyncio.get_running_loop()
            if request.session_id and not user_id.startswith("guest_"):
                session_id = request.session_id
                success = await loop.run_in_executor(None, lambda: session_manager.add_interaction(session_id, last_user_content, full_response, user_id=user_id, model_name=request.model_name, access_token=access_token))
                if not success:
                    raise RuntimeError("Oturum bulunamadı veya seçili modele ait değil.")
            elif not user_id.startswith("guest_"):
                title_guess = last_user_content[:30] + "..." if last_user_content else "Yeni Oturum"
                session_id = await loop.run_in_executor(None, lambda: session_manager.create_session(request.model_name, title_guess, last_user_content, full_response, user_id=user_id, access_token=access_token))
                if not session_id:
                    raise RuntimeError("Oturum kaydedilemedi.")
            else:
                session_id = request.session_id or f"guest_sess_{uuid.uuid4().hex[:8]}\""""

content = content.replace(stream_session_save, stream_session_save_new)


# 12. Session endpoints
content = content.replace(
    """@app.get("/api/sessions")
def get_sessions(http_request: Request, type: str = "agent", component_id: str = ""):
    user_id, access_token = _session_identity(http_request)
    sessions = session_manager.get_sessions_by_model(component_id, user_id=user_id, access_token=access_token)""",
    """@app.get("/api/sessions")
async def get_sessions(http_request: Request, type: str = "agent", component_id: str = ""):
    user_id, access_token = _session_identity(http_request)
    if user_id.startswith("guest_"):
        return {"data": [], "meta": {"page": 1, "limit": 100, "total_pages": 1, "total_count": 0}}
    loop = asyncio.get_running_loop()
    sessions = await loop.run_in_executor(None, lambda: session_manager.get_sessions_by_model(component_id, user_id=user_id, access_token=access_token))"""
)

content = content.replace(
    """@app.get("/api/sessions/{session_id}/runs")
def get_session_runs(session_id: str, http_request: Request):
    user_id, access_token = _session_identity(http_request)
    session = session_manager.get_session(session_id, user_id, access_token)""",
    """@app.get("/api/sessions/{session_id}/runs")
async def get_session_runs(session_id: str, http_request: Request):
    user_id, access_token = _session_identity(http_request)
    if user_id.startswith("guest_"):
        raise HTTPException(status_code=404, detail="Guest sessions are not stored.")
    loop = asyncio.get_running_loop()
    session = await loop.run_in_executor(None, lambda: session_manager.get_session(session_id, user_id, access_token))"""
)

content = content.replace(
    """@app.put("/api/sessions/{session_id}")
def rename_session(session_id: str, request: RenameSessionRequest, http_request: Request):
    user_id, access_token = _session_identity(http_request)
    if session_manager.rename_session(session_id, request.name, user_id, access_token):""",
    """@app.put("/api/sessions/{session_id}")
async def rename_session(session_id: str, request: RenameSessionRequest, http_request: Request):
    user_id, access_token = _session_identity(http_request)
    if user_id.startswith("guest_"):
        raise HTTPException(status_code=404, detail="Guest sessions cannot be renamed.")
    loop = asyncio.get_running_loop()
    success = await loop.run_in_executor(None, lambda: session_manager.rename_session(session_id, request.name, user_id, access_token))
    if success:"""
)

content = content.replace(
    """@app.delete("/api/sessions/{session_id}")
def delete_session(session_id: str, http_request: Request):
    user_id, access_token = _session_identity(http_request)
    if session_manager.delete_session(session_id, user_id, access_token):""",
    """@app.delete("/api/sessions/{session_id}")
async def delete_session(session_id: str, http_request: Request):
    user_id, access_token = _session_identity(http_request)
    if user_id.startswith("guest_"):
        raise HTTPException(status_code=404, detail="Guest sessions cannot be deleted.")
    loop = asyncio.get_running_loop()
    success = await loop.run_in_executor(None, lambda: session_manager.delete_session(session_id, user_id, access_token))
    if success:"""
)

content = content.replace(
    """@app.post("/api/sessions/{session_id}/branch")
def branch_session(session_id: str, request: BranchRequest, http_request: Request):
    user_id, access_token = _session_identity(http_request)
    new_session_id = session_manager.branch_session(session_id, request.run_index, user_id, access_token)""",
    """@app.post("/api/sessions/{session_id}/branch")
async def branch_session(session_id: str, request: BranchRequest, http_request: Request):
    user_id, access_token = _session_identity(http_request)
    if user_id.startswith("guest_"):
        raise HTTPException(status_code=404, detail="Guest sessions cannot be branched.")
    loop = asyncio.get_running_loop()
    new_session_id = await loop.run_in_executor(None, lambda: session_manager.branch_session(session_id, request.run_index, user_id, access_token))"""
)


# 13. RAG / Settings / Logs Auth Fixes
content = content.replace(
    """@app.post("/api/rag/upload")
async def rag_upload(file: UploadFile = File(...), user_id: str = Form(default="default_user")):
    \"\"\"Upload and ingest a document into the RAG knowledge base.\"\"\"
    content = await file.read()""",
    """@app.post("/api/rag/upload")
async def rag_upload(request: Request, file: UploadFile = File(...)):
    \"\"\"Upload and ingest a document into the RAG knowledge base.\"\"\"
    user_id, access_token = _session_identity(request)
    content = await file.read()"""
)

content = content.replace(
    """@app.get("/api/settings")
def get_settings():""",
    """@app.get("/api/settings")
def get_settings(request: Request):
    user_id, access_token = _session_identity(request)"""
)

content = content.replace(
    """@app.post("/api/settings")
def update_settings(req: SettingsRequest):""",
    """@app.post("/api/settings")
def update_settings(req: SettingsRequest, request: Request):
    user_id, access_token = _session_identity(request)"""
)

content = content.replace(
    """@app.get("/api/logs")
def get_logs():""",
    """@app.get("/api/logs")
def get_logs(request: Request):
    user_id, access_token = _session_identity(request)"""
)


with open("app.py", "w", encoding="utf-8") as f:
    f.write(content)
print("Fixes applied.")
