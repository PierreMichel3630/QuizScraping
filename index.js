import express from "express";
import axios from "axios";
import dotenv from "dotenv";
import { wrapper } from "axios-cookiejar-support";
import { CookieJar } from "tough-cookie";
import { createClient } from "@supabase/supabase-js";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

const QUIZYPEDIA_URL = "https://www.quizypedia.fr/get_quiz_game/";
const QUIZYPEDIA_BASE = "https://www.quizypedia.fr";

// Cookie jar pour stocker csrftoken + session
const jar = new CookieJar();
const client = wrapper(
  axios.create({
    jar,
    withCredentials: true
  })
);

//SUPABASE
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_ANON_KEY
);

app.get("/quizipedia", async (req, res) => {
    const language = 1 // 1 FR  / 2 ENGLISH

    const title = "Principaux empereurs romains"
    const quizIds = [60 ,63, 35989];

    try {
        const resTheme = await supabase
          .from("theme")
          .insert({
            enabled: false,
            validate: true
          })
          .select("id")
          .single();
        if(resTheme.error) { throw resTheme.error}
        const themeId = resTheme.data.id;

        const resThemeTranslation = await supabase
          .from("themetranslation")
          .insert({
            name: title,
            namelower: title.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase(),
            language: language,
            theme: themeId
          });
        if(resThemeTranslation.error) { throw resThemeTranslation.error}

        // 1️⃣ GET initial pour récupérer le cookie CSRF
        await client.get(QUIZYPEDIA_BASE, {
            headers: {
                "User-Agent":
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
            }
        });

        // 2️⃣ Récupération du token CSRF depuis les cookies
        const cookies = await jar.getCookies(QUIZYPEDIA_BASE);
        const csrfToken = cookies.find(c => c.key === "csrftoken")?.value;

        if (!csrfToken) {
        return res.status(500).json({
            error: "CSRF token introuvable"
        });
        }

        let result = []
        for (const quizId of quizIds) {
            const response = await client.post(
                QUIZYPEDIA_URL,
                {
                    quiz_id: Number(quizId),
                    game_mode: "quiz_standard"
                },
                {
                    headers: {
                    "Content-Type": "application/json",
                    "User-Agent":
                        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
                    "Referer": QUIZYPEDIA_BASE,
                    "Origin": QUIZYPEDIA_BASE,
                    "X-CSRFToken": csrfToken
                    }
                }
            );
            result = [...result, ...response.data.quiz_items]
        
        }

        for (const value of result) {
            const question = {
                difficulty :'FACILE',
                typequestion: 'QCM',
                enabled: true,
                validate: true,
                isqcm: true
            }
            
            const resQuestion = await supabase
                .from("question")
                .insert(question)
                .select("id")
                .single();
            if(resQuestion.error) { throw resQuestion.error}
            const questionId = resQuestion.data.id;

            const extra = value.hints ? [...value.hints].reduce((acc, v) => `${acc} ${v.type} : ${v.value} \n`, ''): null

            const questiontranslation = {
                language: language,
                question: questionId,
                label: value.question,
                extra: extra
            }
            const resQuestiontranslation = await supabase
                .from("questiontranslation")
                .insert(questiontranslation);
            if(resQuestiontranslation.error) { throw resQuestiontranslation.error}

            const answerset = {
                name: null
            }
            const resAnswerset = await supabase
                .from("answerset")
                .insert(answerset)
                .select("id")
                .single();
            if(resAnswerset.error) { throw resAnswerset.error}
            const answersetId = resAnswerset.data.id;

            const answers  =[...value.proposed_responses]
            const indexCorrectAnswer = value.response_index
            let idCorrectanswers = undefined

            for (let index = 0; index < answers.length; index++) {
                const answerValue = answers[index];

                const answerToInsert = {
                    answerset: answersetId,
                };

                const resAnswer = await supabase
                    .from("answer")
                    .insert(answerToInsert)
                    .select("id")
                    .single();

                if(resAnswer.error) { throw resAnswer.error}

                const answerId = resAnswer.data.id;

                if (index === indexCorrectAnswer) {
                    idCorrectanswers = answerId;
                }
                const answerstranslations = {
                    language: language,
                    label: answerValue.response,
                    answer: answerId,
                    otherlabel: []
                }
                const resAnswerstranslations = await supabase.from("answertranslation").insert(answerstranslations)
                if(resAnswerstranslations.error) { throw resAnswerstranslations.error}
            }

            const questionanswer = {
                question: questionId,
                answer: idCorrectanswers
            }
            const resQuestionanswer = await supabase
                .from("questionanswer")
                .insert(questionanswer);
            if(resQuestionanswer.error) { throw resQuestionanswer.error}

            const questiontheme = {
                question: questionId,
                theme: themeId
            }
            const resQuestiontheme= await supabase
                .from("questiontheme")
                .insert(questiontheme);
            if(resQuestiontheme.error) { throw resQuestiontheme.error}
        }

        res.json(true);
    } catch (error) {
        console.log(error)
        if (error.response) {
            return res.status(error.response.status).json({
                error: "Erreur Quizypedia",
                status: error.response.status,
                details: error.response.data
            });
        }

        res.status(500).json({
        error: "Erreur serveur",
        message: error.message
        });
    }
});

app.listen(PORT, () => {
  console.log(`✅ API lancée sur http://localhost:${PORT}`);
});