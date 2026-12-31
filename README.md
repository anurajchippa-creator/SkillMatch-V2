# SkillMatch v2 — Student Skill Assessment & Team Management

A plain **HTML + CSS + JavaScript** website with a free **Supabase** database behind it.

> v1 (Java Swing + Spring Boot + MySQL) lives in my old repo. v2 does the same job as a website.

A web app where **students prove their skills with tests** and **faculty match them to projects, approve teams and track progress**.

Version 2 of my Project-Based Learning (PBL) project for the Java course. Version 1 was Java Swing + Spring Boot + MySQL. Version 2 is rebuilt as a website with **HTML, CSS and JavaScript** on **Supabase (PostgreSQL)**, so it can be deployed for free and opened in any browser.

| 🌐 **Live site** |https://skillmatch-v2.vercel.app|

## Features

**Student**
- Register and log in with email or roll number
- Add skills and choose a level (Beginner to Expert)
- Take skill tests: the score is calculated by the database and sets the verified level
- See open projects ranked by how well they match my skills
- Propose a team for a project and see its skill gap before sending
- Track module progress (team leaders can update it) and team performance

**Faculty** (needs a secret faculty code to register)
- Create projects with required skills and modules
- Recommend the best students for a project (match score)
- Review team proposals with a skill-gap table, then approve or reject
- Update module progress, see the team performance rating
- Manage the question bank (students never see the correct answers)
- Download or print a full report

---

## How it works

```
Browser (HTML / CSS / JavaScript)  ──►  Supabase
 index.html, css/, js/                   • PostgreSQL database (tables from schema.sql)
                                         • Auth (login, hashed passwords)
                                         • Row Level Security (who may read / change which rows)
                                         • SQL functions: submit_test, propose_team,
                                           decide_team, set_task_progress
```
## Tech stack

| Layer | Technology |
|---|---|
| Frontend | HTML5, CSS3, vanilla JavaScript (no framework, no build step) |
| Backend / Database | Supabase: PostgreSQL, Auth, Row Level Security, SQL functions |
| Hosting | Vercel (any static host works) |
| Version control | Git + GitHub |

---

## Project structure

```
skillmatch-web/
├── index.html              
├── css/
│   └── styles.css          
├── js/
│   ├── config.js           
│   ├── ui.js               
│   ├── data.js            
│   ├── logic.js           
│   ├── app.js              
│   └── pages/
│       ├── shared.js       
│       ├── student.js     
│       └── faculty.js      
├── supabase/
│   ├── schema.sql          
│   ├── seed.sql            
│   ├── sample_data.sql     
│   └── sample_data_plus.sql 
├── screenshots/            
└── README.md
```

## What I learned

- How a frontend talks to a backend, and what REST, tables, keys and joins mean in practice
- Designing a relational database and writing SQL, functions and security policies
- Row Level Security and why a browser can safely call a database
- Preventing XSS by never putting user text into `innerHTML`
- Deploying a real app with Git, GitHub, Supabase and Vercel

[LinkedIn](https://www.linkedin.com/) · [GitHub](https://github.com/)
