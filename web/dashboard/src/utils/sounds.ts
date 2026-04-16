/**
 * 声音播放工具函数
 */

const playSound = (soundPath: string, soundName: string): Promise<void> => {
  return new Promise((resolve, reject) => {
    try {
      const audio = new Audio(soundPath);
      
      audio.addEventListener('loadeddata', () => {
        console.log(`🔊 Sound loaded: ${soundName}`);
      });
      
      audio.addEventListener('error', (e) => {
        console.error(`❌ Sound error (${soundName}):`, e);
        reject(new Error(`Failed to load sound: ${soundName}`));
      });
      
      audio.addEventListener('ended', () => {
        console.log(`✅ Sound played successfully: ${soundName}`);
        resolve();
      });
      
      const playPromise = audio.play();
      
      if (playPromise !== undefined) {
        playPromise
          .then(() => {
            console.log(`▶️ Playing sound: ${soundName}`);
          })
          .catch((err) => {
            console.error(`❌ Failed to play sound (${soundName}):`, err);
            reject(err);
          });
      }
    } catch (error) {
      console.error(`❌ Failed to create audio (${soundName}):`, error);
      reject(error);
    }
  });
};

export const playOrderFilledSound = () => {
  return playSound('/sounds/order-filled.mp3', '订单成交声音').catch((err) => {
    console.warn('Failed to play order filled sound:', err);
  });
};

export const playNewsAlertSound = () => {
  return playSound('/sounds/news-alert.mp3', '新闻提醒声音').catch((err) => {
    console.warn('Failed to play news alert sound:', err);
  });
};

export const playOrderPlacedSound = () => {
  // 使用订单成交声音作为下单声音（如果没有单独的下单声音文件）
  return playSound('/sounds/order-filled.mp3', '下单声音').catch((err) => {
    console.warn('Failed to play order placed sound:', err);
  });
};

export const playErrorSound = () => {
  // 如果没有错误声音文件，使用订单成交声音作为替代
  return playSound('/sounds/order-filled.mp3', '错误声音').catch((err) => {
    console.warn('Failed to play error sound:', err);
  });
};

export const playAlertSound = () => {
  return playSound('/sounds/alert.mp3', '价格提醒声音').catch((err) => {
    console.warn('Failed to play alert sound:', err);
  });
};
