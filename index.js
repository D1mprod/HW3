require('dotenv').config();
const { Bot, session, InlineKeyboard } = require('grammy');

// Перевіряємо наявність токена
const token = process.env.BOT_TOKEN;
if (!token) {
    console.error('Помилка: BOT_TOKEN не знайдено в .env файлі!');
    process.exit(1);
}

// Створюємо екземпляр бота
const bot = new Bot(token);

// Використовуємо сесії для збереження стану та даних користувача
bot.use(session({
    initial: () => ({
        step: 'idle',
        profile: {}
    }),
}));

// Функції для підрахунку калорій
function calculateBMR(weight, height, age, sex) {
    if (sex === 'male') {
        return 10 * weight + 6.25 * height - 5 * age + 5;
    } else {
        return 10 * weight + 6.25 * height - 5 * age - 161;
    }
}

const activityMultipliers = {
    'low': 1.2,
    'light': 1.375,
    'medium': 1.55,
    'high': 1.725
};

function calculateTDEE(bmr, activity) {
    return bmr * (activityMultipliers[activity] || 1.2);
}

// Команда /start
bot.command('start', (ctx) => {
    ctx.reply('Привіт! Я бот для підрахунку калорій. Використовуй /set_profile, щоб налаштувати свій профіль.');
});

// Команда /help
bot.command('help', (ctx) => {
    ctx.reply('Доступні команди:\n/start - Почати роботу\n/set_profile - Налаштувати профіль\n/my_profile - Переглянути профіль\n/help - Список команд');
});

// Команда /set_profile
bot.command('set_profile', (ctx) => {
    ctx.session.step = 'awaiting_age';
    ctx.reply('Введіть ваш вік (від 10 до 100):');
});

// Команда /my_profile
bot.command('my_profile', (ctx) => {
    const { age, height, weight, sex, activity, bmr, tdee } = ctx.session.profile;

    if (!age) {
        return ctx.reply('Ваш профіль ще не налаштований. Використовуйте /set_profile.');
    }

    const activityLabels = {
        'low': 'Низький (1.2)',
        'light': 'Помірний (1.375)',
        'medium': 'Середній (1.55)',
        'high': 'Високий (1.725)'
    };

    ctx.reply(`📊 Ваш профіль:
Вік: ${age}
Зріст: ${height} см
Вага: ${weight} кг
Стать: ${sex === 'male' ? 'Чоловік' : 'Жінка'}
Активність: ${activityLabels[activity]}

🔥 BMR: ${bmr.toFixed(2)} ккал
⚡️ TDEE: ${tdee.toFixed(2)} ккал`);
});

// Обробка вводу даних профілю
bot.on('message:text', async (ctx) => {
    const step = ctx.session.step;
    const text = ctx.message.text;

    if (step === 'idle') {
        // Стандартна відповідь, якщо не в процесі налаштування профілю
        if (text.toLowerCase() === 'привіт' || text.toLowerCase() === 'hello') {
            return ctx.reply('Привіт! Чим можу допомогти?');
        }
        return ctx.reply('Я отримую твої повідомлення, але зараз я готовий допомогти з профілем. Спробуй /set_profile.');
    }

    if (step === 'awaiting_age') {
        const age = parseInt(text);
        if (isNaN(age) || age < 10 || age > 100) {
            return ctx.reply('Будь ласка, введіть коректний вік (число від 10 до 100):');
        }
        ctx.session.profile.age = age;
        ctx.session.step = 'awaiting_height';
        return ctx.reply('Введіть ваш зріст у см (від 100 до 250):');
    }

    if (step === 'awaiting_height') {
        const height = parseInt(text);
        if (isNaN(height) || height < 100 || height > 250) {
            return ctx.reply('Будь ласка, введіть коректний зріст (число від 100 до 250):');
        }
        ctx.session.profile.height = height;
        ctx.session.step = 'awaiting_weight';
        return ctx.reply('Введіть вашу вагу у кг (від 30 до 300):');
    }

    if (step === 'awaiting_weight') {
        const weight = parseInt(text);
        if (isNaN(weight) || weight < 30 || weight > 300) {
            return ctx.reply('Будь ласка, введіть коректну вагу (число від 30 до 300):');
        }
        ctx.session.profile.weight = weight;
        ctx.session.step = 'awaiting_sex';
        
        const keyboard = new InlineKeyboard()
            .text('Чоловік', 'sex_male')
            .text('Жінка', 'sex_female');
        
        return ctx.reply('Виберіть вашу стать:', { reply_markup: keyboard });
    }

    if (step === 'awaiting_activity') {
        // Якщо користувач ввів текст замість натискання кнопки
        return ctx.reply('Будь ласка, оберіть рівень активності за допомогою кнопок.');
    }
});

// Обробка натискання кнопок для статі
bot.callbackQuery(/^sex_(male|female)$/, async (ctx) => {
    if (ctx.session.step !== 'awaiting_sex') return;
    
    const sex = ctx.match[1];
    ctx.session.profile.sex = sex;
    ctx.session.step = 'awaiting_activity';
    
    const keyboard = new InlineKeyboard()
        .text('Низький (low)', 'activity_low').row()
        .text('Помірний (light)', 'activity_light').row()
        .text('Середній (medium)', 'activity_medium').row()
        .text('Високий (high)', 'activity_high');
    
    await ctx.answerCallbackQuery();
    await ctx.editMessageText('Оберіть ваш рівень активності:', { reply_markup: keyboard });
});

// Обробка натискання кнопок для активності
bot.callbackQuery(/^activity_(low|light|medium|high)$/, async (ctx) => {
    if (ctx.session.step !== 'awaiting_activity') return;
    
    const activity = ctx.match[1];
    ctx.session.profile.activity = activity;
    
    const { weight, height, age, sex } = ctx.session.profile;
    const bmr = calculateBMR(weight, height, age, sex);
    const tdee = calculateTDEE(bmr, activity);
    
    ctx.session.profile.bmr = bmr;
    ctx.session.profile.tdee = tdee;
    ctx.session.step = 'idle';
    
    await ctx.answerCallbackQuery();
    await ctx.editMessageText(`✅ Налаштування завершено!
Ваш BMR: ${bmr.toFixed(2)} ккал
Ваш TDEE: ${tdee.toFixed(2)} ккал

Ви можете переглянути свій профіль за допомогою /my_profile.`);
});

// Запуск бота
console.log('Бот запускається...');
bot.start();
