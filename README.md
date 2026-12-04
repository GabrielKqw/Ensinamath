# RoadMath - Daily Math Challenges

<img width="1887" height="907" alt="Screenshot_1" src="https://github.com/user-attachments/assets/a6471a76-057c-417f-83cd-4c9057889e51" />

<img width="1891" height="893" alt="Screenshot_2" src="https://github.com/user-attachments/assets/224e03af-ec5f-46c2-aab3-a2b867f0d0d7" />


RoadMath is a free educational web application designed to improve mathematical reasoning through daily challenges. The platform provides three questions every day, organized by difficulty, with detailed solutions and tools to track learning progress over time.

**Live Demo:** https://roadmath.vercel.app

## Key Features

- **Daily Challenges**: Three mathematical questions per day, divided into easy, medium, and hard difficulty levels.
- **Detailed Solutions**: Step-by-step explanations displayed after submitting an answer.
- **Interactive Whiteboard**: A digital workspace for calculations, drawings, and mathematical reasoning.
- **Resolution Timer**: Optional time tracking for each question.
- **Performance Statistics**: Track accuracy, study streaks, completed challenges, and performance by subject and difficulty.
- **Review Recommendations**: Identification of subjects that require further practice based on previous answers.
- **Progress History**: Persistent learning statistics and daily challenge results.
- **Customizable Interface**: Light and dark themes with a responsive design.

## Technologies Used

- **Frontend**: React, Next.js, TypeScript, Tailwind CSS
- **Backend**: Next.js, Node.js, PostgreSQL
- **Database**: Supabase
- **Mathematical Rendering**: KaTeX
- **Tools**: Docker, npm, Git, GitHub Actions
- **Deployment**: Vercel

## Question Bank

- 300 mathematical questions
- 100 daily challenges
- 17 mathematical subjects
- 123 subtopics
- Three difficulty levels

## Prerequisites

Before starting, install:

- Node.js
- npm
- Docker Desktop
- Git

## Project Setup

1. Clone the repository:

```bash
git clone https://github.com/Kuhora/RoadMath.git
cd RoadMath
```

2. Install dependencies:

```bash
npm ci
```

3. Configure the local environment and database following the [local setup guide](docs/development/local-setup.md).

4. Start the development server:

```bash
npm run dev
```

## How It Works

A new challenge becomes available every day according to the America/Sao_Paulo timezone.

After submitting an answer, the application displays the correct alternative and its mathematical explanation. Learning progress is stored locally and accumulated across multiple days.

Question correction is performed on the server, preventing correct answers and solutions from being exposed before submission.

## Project Status

The project is deployed and available for public use.
