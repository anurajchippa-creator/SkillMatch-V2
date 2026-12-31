-- =====================================================================
--  SkillMatch v2  ·  STARTER DATA  (run AFTER schema.sql)
--  Adds the 8 skills and the 17 default test questions from v1.
--  No student names are included: people register themselves on the site.
-- =====================================================================

insert into public.skills (name, category) values
  ('Java',               'Programming'),
  ('Spring Boot',        'Backend'),
  ('MySQL',              'Database'),
  ('React',              'Frontend'),
  ('Python',             'Programming'),
  ('Machine Learning',   'AI'),
  ('Project Management', 'Soft Skill'),
  ('Git',                'Tools')
on conflict do nothing;

do $$
begin
  if exists (select 1 from public.questions where author_name = 'System Default') then
    return;   -- already seeded
  end if;

  insert into public.questions
    (course, question_text, option_a, option_b, option_c, option_d, correct_option, author_name)
  values
    ('Java', 'Which keyword is used to inherit a class in Java?', 'implements', 'extends', 'inherits', 'super', 'B', 'System Default'),
    ('Java', 'What is the default value of a boolean in Java?', 'true', 'false', 'null', '0', 'B', 'System Default'),
    ('Java', 'Which of these is not a Java primitive type?', 'int', 'boolean', 'String', 'char', 'C', 'System Default'),

    ('Spring Boot', 'Which annotation marks a Spring Boot main class?', '@SpringBootApplication', '@EnableAutoConfiguration', '@Configuration', '@Component', 'A', 'System Default'),
    ('Spring Boot', 'What does @RestController combine?', '@Controller + @ResponseBody', '@Service + @Repository', '@Entity + @Table', '@Bean + @Component', 'A', 'System Default'),

    ('MySQL', 'Which SQL clause filters rows?', 'ORDER BY', 'GROUP BY', 'WHERE', 'HAVING', 'C', 'System Default'),
    ('MySQL', 'Which command creates a new table?', 'MAKE TABLE', 'CREATE TABLE', 'NEW TABLE', 'ADD TABLE', 'B', 'System Default'),

    ('React', 'What is used to pass data to a child component?', 'state', 'props', 'context', 'redux', 'B', 'System Default'),
    ('React', 'Which hook is used for side effects?', 'useState', 'useEffect', 'useContext', 'useReducer', 'B', 'System Default'),

    ('Python', 'How do you create a list in Python?', 'list = {}', 'list = []', 'list = ()', 'list = <>', 'B', 'System Default'),
    ('Python', 'Which keyword defines a function?', 'func', 'def', 'function', 'lambda', 'B', 'System Default'),

    ('Git', 'Which command stages all changes?', 'git add .', 'git commit -a', 'git stage', 'git push', 'A', 'System Default'),
    ('Git', 'Which command creates a new branch?', 'git branch new', 'git checkout -b new', 'git new branch', 'Both A and B', 'D', 'System Default'),

    ('Project Management', 'What does Agile emphasize?', 'Heavy documentation', 'Iterative development', 'Waterfall phases', 'No testing', 'B', 'System Default'),
    ('Project Management', 'What is a common Agile ceremony?', 'Daily Standup', 'Annual Review', 'Quarterly Audit', 'None', 'A', 'System Default'),

    ('Machine Learning', 'What is supervised learning?', 'Learning without labels', 'Learning with labeled data', 'Reinforcement only', 'Unsupervised clustering', 'B', 'System Default'),
    ('Machine Learning', 'Which library is popular for ML in Python?', 'NumPy', 'Pandas', 'Scikit-learn', 'All of the above', 'D', 'System Default');
end;
$$;
