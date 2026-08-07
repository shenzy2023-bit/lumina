import logging
import asyncio
import json
from typing import List, AsyncGenerator

logger = logging.getLogger(__name__)

class CouncilManager:
    """
    Yapay Zeka Konseyi yöneticisi.
    Kullanıcının istemini sırayla farklı üye modellere sorar, 
    aldığı yanıtları toplar ve son olarak Yargıç (Judge) modele iletip sentezletir.
    """
    
    @staticmethod
    async def stream_council(
        router,
        messages: list,
        council_members: List[dict],
        judge_model: str,
        max_tokens: int,
        temperature: float
    ) -> AsyncGenerator[str, None]:
        
        last_user_msg = next((m for m in reversed(messages) if m["role"] == "user"), None)
        if not last_user_msg:
            yield f"data: {json.dumps({'error': 'No user message found.', 'done': True})}\n\n"
            return

        original_content = last_user_msg["content"]
        
        # We start with empty chunk instead of text since we handle layout in frontend
        yield f"data: {json.dumps({'chunk': '', 'done': False})}\n\n"
        await asyncio.sleep(0.05)

        council_responses = {}
        full_context_for_judge = ""
        
        # 1. Konsey Üyelerinden Görüş Al
        for member in council_members:
            model_name = member.get("model", "")
            role_name = member.get("role_name", "")
            role_prompt = member.get("role_prompt", "")
            display_name = f"{role_name} - {model_name}" if role_name else model_name
            
            tag_start = f'<council_member name="{display_name}">\n'
            full_context_for_judge += tag_start
            yield f"data: {json.dumps({'chunk': tag_start, 'done': False})}\n\n"
            await asyncio.sleep(0.05)
            
            import copy
            member_messages = copy.deepcopy(messages)
            if role_prompt:
                sys_msgs = [m for m in member_messages if m.get("role") == "system"]
                if sys_msgs:
                    sys_msgs[0]["content"] += f"\n\n[GÖREV VE ROL]: {role_prompt}"
                else:
                    member_messages.insert(0, {"role": "system", "content": f"[GÖREV VE ROL]: {role_prompt}"})
            
            try:
                router._switch_model(model_name)
                engine = router.active_engine
                has_stream = hasattr(engine, "stream_generate")
                
                full_member_response = ""
                if has_stream:
                    async for chunk in engine.stream_generate(member_messages, max_new_tokens=max_tokens, temperature=temperature):
                        full_member_response += chunk
                        yield f"data: {json.dumps({'chunk': chunk, 'done': False})}\n\n"
                        await asyncio.sleep(0)
                else:
                    loop = asyncio.get_event_loop()
                    full_member_response = await loop.run_in_executor(
                        None,
                        lambda m=model_name, msgs=member_messages: router.generate(
                            messages=msgs,
                            model_name=m,
                            max_new_tokens=max_tokens,
                            temperature=temperature
                        )
                    )
                    words = full_member_response.split(" ")
                    for i in range(0, len(words), 3):
                        chunk = " ".join(words[i:i+3]) + " "
                        yield f"data: {json.dumps({'chunk': chunk, 'done': False})}\n\n"
                        await asyncio.sleep(0.01)
                
                council_responses[model_name] = full_member_response
                tag_end = "\n</council_member>\n"
                full_context_for_judge += full_member_response + tag_end
                yield f"data: {json.dumps({'chunk': tag_end, 'done': False})}\n\n"
                
            except Exception as e:
                logger.error(f"Konsey üyesi '{model_name}' hatası: {e}")
                err_msg = f"*(Bu üye yanıt veremedi: {str(e)})*"
                council_responses[model_name] = err_msg
                tag_end = "\n</council_member>\n"
                full_context_for_judge += err_msg + tag_end
                yield f"data: {json.dumps({'chunk': f'{err_msg}{tag_end}', 'done': False})}\n\n"

        # 2. Yargıç (Judge) Modeli Hazırla
        judge_tag_start = f'<council_judge name="{judge_model}">\n'
        yield f"data: {json.dumps({'chunk': judge_tag_start, 'done': False})}\n\n"
        
        judge_prompt = (
            f"Sen bir Yapay Zeka Konseyi'nin Yüce Yargıcısın. Artık sadece kullanıcıyı destekleyen standart bir asistan değilsin.\n"
            f"Kullanıcının fikrine karşı farklı disiplinlerden ve stratejik açılardan bakan konsey üyelerinin raporları aşağıdadır.\n\n"
            f"Kullanıcı Sorusu: {original_content}\n\n"
            f"--- KONSEY ÜYELERİNİN GÖRÜŞLERİ ---\n"
        )
        for model_name, resp in council_responses.items():
            judge_prompt += f"[{model_name}]:\n{resp}\n\n"
            
        judge_prompt += (
            f"-----------------------------------\n\n"
            f"Senin görevin: Üyelerin sunduğu zıt görüşleri, prensipleri ve fırsatları objektif bir şekilde sentezlemektir. "
            f"Fikrin mantıklı olup olmadığına dair net ve tarafsız bir karar ver, ardından eyleme geçirici bir aksiyon planı oluştur.\n"
            f"Nihai kararı doğrudan ver, giriş cümlesi uzatma."
        )

        judge_messages = [{"role": "user", "content": judge_prompt}]

        # 3. Yargıç Çıktısını Üret
        final_full = full_context_for_judge + judge_tag_start
        try:
            router._switch_model(judge_model)
            engine = router.active_engine
            has_stream = hasattr(engine, "stream_generate")
            
            final_response = ""
            if has_stream:
                async for chunk in engine.stream_generate(judge_messages, max_new_tokens=max_tokens*2, temperature=temperature):
                    final_response += chunk
                    final_full += chunk
                    yield f"data: {json.dumps({'chunk': chunk, 'done': False})}\n\n"
                    await asyncio.sleep(0)
            else:
                loop = asyncio.get_event_loop()
                final_response = await loop.run_in_executor(
                    None,
                    lambda: router.generate(
                        messages=judge_messages,
                        model_name=judge_model,
                        max_new_tokens=max_tokens*2,
                        temperature=temperature
                    )
                )
                words = final_response.split(" ")
                for i in range(0, len(words), 3):
                    chunk = " ".join(words[i:i+3]) + " "
                    final_full += chunk
                    yield f"data: {json.dumps({'chunk': chunk, 'done': False})}\n\n"
                    await asyncio.sleep(0.01)
                    
        except Exception as e:
            logger.error(f"Yargıç modeli '{judge_model}' hatası: {e}")
            err_msg = f"*(Yargıç değerlendirme yapamadı: {str(e)})*"
            final_full += err_msg
            yield f"data: {json.dumps({'chunk': f'{err_msg}\\n</council_judge>\\n', 'done': False})}\n\n"
            
        # Signaling end of stream
        final_full += "\n</council_judge>\n"
        yield f"data: {json.dumps({'chunk': '\\n</council_judge>\\n', 'done': True, 'full_context': final_full})}\n\n"

    @staticmethod
    def sync_council(
        router,
        messages: list,
        council_members: List[dict],
        judge_model: str,
        max_tokens: int,
        temperature: float
    ) -> str:
        last_user_msg = next((m for m in reversed(messages) if m["role"] == "user"), None)
        if not last_user_msg:
            return "Hata: Kullanıcı mesajı bulunamadı."
        
        full_output = ""
        council_responses = {}
        
        for member in council_members:
            model_name = member.get("model", "")
            role_name = member.get("role_name", "")
            role_prompt = member.get("role_prompt", "")
            display_name = f"{role_name} - {model_name}" if role_name else model_name
            
            full_output += f'<council_member name="{display_name}">\n'
            
            import copy
            member_messages = copy.deepcopy(messages)
            if role_prompt:
                sys_msgs = [m for m in member_messages if m.get("role") == "system"]
                if sys_msgs:
                    sys_msgs[0]["content"] += f"\n\n[GÖREV VE ROL]: {role_prompt}"
                else:
                    member_messages.insert(0, {"role": "system", "content": f"[GÖREV VE ROL]: {role_prompt}"})
                    
            try:
                router._switch_model(model_name)
                resp = router.generate(
                    messages=member_messages,
                    model_name=model_name,
                    max_new_tokens=max_tokens,
                    temperature=temperature
                )
                council_responses[model_name] = resp
                full_output += f"{resp}\n</council_member>\n"
            except Exception as e:
                council_responses[model_name] = f"Hata: {str(e)}"
                full_output += f"*(Bu üye yanıt veremedi: {str(e)})*\n</council_member>\n"
                
        full_output += f'<council_judge name="{judge_model}">\n'
        
        judge_prompt = (
            f"Sen bir Yapay Zeka Konseyi'nin Yüce Yargıcısın. Artık sadece kullanıcıyı destekleyen standart bir asistan değilsin.\n"
            f"Kullanıcının fikrine karşı farklı disiplinlerden ve stratejik açılardan bakan konsey üyelerinin raporları aşağıdadır.\n\n"
            f"Kullanıcı Sorusu: {last_user_msg['content']}\n\n"
            f"--- KONSEY ÜYELERİNİN GÖRÜŞLERİ ---\n"
        )
        for model_name, resp in council_responses.items():
            judge_prompt += f"[{model_name}]:\n{resp}\n\n"
            
        judge_prompt += (
            f"-----------------------------------\n\n"
            f"Senin görevin: Üyelerin sunduğu zıt görüşleri, prensipleri ve fırsatları objektif bir şekilde sentezlemektir. "
            f"Fikrin mantıklı olup olmadığına dair net ve tarafsız bir karar ver, ardından eyleme geçirici bir aksiyon planı oluştur."
        )

        try:
            router._switch_model(judge_model)
            final_resp = router.generate(
                messages=[{"role": "user", "content": judge_prompt}],
                model_name=judge_model,
                max_new_tokens=max_tokens*2,
                temperature=temperature
            )
            full_output += final_resp
        except Exception as e:
            full_output += f"*(Yargıç değerlendirme yapamadı: {str(e)})*"
            
        full_output += "\n</council_judge>\n"
        return full_output
