import logging
from crawl4ai import AsyncWebCrawler

logger = logging.getLogger(__name__)

class CrawlerManager:
    _instance = None
    
    @classmethod
    def get_instance(cls):
        if cls._instance is None:
            cls._instance = cls()
        return cls._instance
        
    async def crawl_urls(self, urls: list[str]) -> dict[str, str]:
        results = {}
        if not urls:
            return results
            
        try:
            async with AsyncWebCrawler(verbose=False) as crawler:
                for url in urls:
                    try:
                        logger.info(f"Crawl4AI: Taranıyor -> {url}")
                        result = await crawler.arun(url=url)
                        # Markdown varsa kullan, yoksa ham HTML (veya arındırılmış metin) al
                        results[url] = result.markdown if result.markdown else str(result.html)
                        logger.info(f"Crawl4AI: Başarılı -> {url}")
                    except Exception as e:
                        logger.error(f"Crawl4AI {url} tarama hatası: {e}")
                        results[url] = f"[TARAMA HATASI: {e}]"
        except Exception as e:
            logger.error(f"Crawl4AI başlatma hatası: {e}")
            
        return results
